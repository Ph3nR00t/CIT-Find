let itemType = 'found';
let selectedFile = null;
let compressedFile = null;
let previewObjectUrl = null;
let compressing = false;
let compressionToken = 0;
let currentItem = null;
let currentUser = null;

const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;
const MAX_COMPRESSED_BYTES = 3 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1600;
const IMAGE_QUALITY = 0.82;

const ITEMS_CACHE_KEY = 'citfind_items_v2';
const ITEMS_CACHE_MAX_AGE = 10 * 60 * 1000;
const ITEMS_FRESH_KEY = 'citfind_items_fresh_after';
const ITEMS_PAGE_SIZE = 60;
let visibleItemCount = ITEMS_PAGE_SIZE;

const SSO_EMAIL = 'sso@cit.edu';
const SSD_EMAIL = 'ssd@cit.edu';

// ---------- Toast notification ----------
function showToast(title, message = '', type = 'success', duration = 4000) {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.innerHTML = `
        <div class="toast-icon"><i class="fas ${type === 'error' ? 'fa-exclamation' : 'fa-check'}"></i></div>
        <div class="toast-text">
            <div class="toast-title">${escapeHtml(title)}</div>
            ${message ? `<div class="toast-message">${escapeHtml(message)}</div>` : ''}
        </div>
        <button type="button" class="toast-close">&times;</button>
    `;

    const dismiss = () => {
        toast.classList.add('hide');
        setTimeout(() => toast.remove(), 300);
    };
    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    container.appendChild(toast);
    setTimeout(dismiss, duration);
}

// ---------- Item helpers ----------
function isAtSso(item) {
    return item.item_type === 'found' && item.held_by === 'sso';
}

function contactButtonText(item) {
    if (item.item_type === 'lost') return 'I found this, contact owner';
    return isAtSso(item) ? 'This is mine, contact SSO' : 'This is mine, contact finder';
}

// ---------- Report form ----------
function updateHeldByUI() {
    const group = document.getElementById('heldByGroup');
    const select = document.getElementById('heldBy');
    const hint = document.getElementById('heldByHint');
    const emailInput = document.getElementById('email');
    const emailLabel = document.getElementById('emailLabel');
    const isFound = itemType === 'found';
    const atSso = isFound && select.value === 'sso';

    group.style.display = isFound ? 'block' : 'none';
    if (isFound) {
        hint.textContent = atSso
            ? 'Your email is not needed.'
            : 'Your email is visible so the right owner can contact you.';
    }

    if (atSso) {
        // Remember what was typed so it comes back if the choice changes.
        if (!emailInput.disabled) emailInput.dataset.saved = emailInput.value;
        emailInput.value = '';
        emailInput.disabled = true;
        emailInput.required = false;
        emailInput.placeholder = 'Not needed for items handed to the SSO';
        emailLabel.textContent = 'Contact Email (not needed)';
    } else {
        emailInput.disabled = false;
        emailInput.required = true;
        emailInput.placeholder = '';
        emailLabel.textContent = 'Contact Email *';
        if (emailInput.dataset.saved !== undefined) {
            emailInput.value = emailInput.dataset.saved;
            delete emailInput.dataset.saved;
        }
    }
}

function setItemType(type) {
    itemType = type;
    const foundBtn = document.getElementById('foundBtn');
    const lostBtn = document.getElementById('lostBtn');
    if (type === 'found') {
        foundBtn.classList.add('active-found');
        lostBtn.classList.remove('active-lost');
    } else {
        lostBtn.classList.add('active-lost');
        foundBtn.classList.remove('active-found');
    }
    updateHeldByUI();
}

function openReportModal() {
    document.getElementById('reportModal').classList.add('active');
}

function closeReportModal() {
    document.getElementById('reportModal').classList.remove('active');
    resetForm();
}

function resetForm() {
    document.getElementById('reportForm').reset();
    if (currentUser && currentUser.email) {
        document.getElementById('email').value = currentUser.email;
    }
    selectedFile = null;
    compressedFile = null;
    compressing = false;
    compressionToken += 1;
    clearImagePreview();
    itemType = 'found';
    document.getElementById('foundBtn').classList.add('active-found');
    document.getElementById('lostBtn').classList.remove('active-lost');
    delete document.getElementById('email').dataset.saved;
    updateHeldByUI();
}

document.getElementById('heldBy').addEventListener('change', updateHeldByUI);
updateHeldByUI();

function clearImagePreview() {
    if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
        previewObjectUrl = null;
    }
    const preview = document.getElementById('imagePreview');
    const img = document.getElementById('previewImg');
    if (preview) preview.style.display = 'none';
    if (img) img.removeAttribute('src');
}

function showImagePreview(file) {
    if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = URL.createObjectURL(file);
    document.getElementById('previewImg').src = previewObjectUrl;
    document.getElementById('imagePreview').style.display = 'block';
}

function decodeImage(file) {
    if (typeof createImageBitmap === 'function') {
        try {
            return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
                return decodeImageWithElement(file);
            });
        } catch {
            return decodeImageWithElement(file);
        }
    }
    return decodeImageWithElement(file);
}

function decodeImageWithElement(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Unable to read that image. Please try another file.'));
        };
        img.src = url;
    });
}

function canvasToBlob(canvas, quality) {
    return new Promise((resolve) => {
        if (canvas.toBlob) {
            canvas.toBlob(resolve, 'image/jpeg', quality);
        } else {
            resolve(null);
        }
    });
}

async function compressImage(file) {
    // Canvas would flatten animated GIFs, so keep them as-is.
    if (file.type === 'image/gif') {
        if (file.size > MAX_COMPRESSED_BYTES) {
            throw new Error('That GIF is too large. Please choose one under 3MB.');
        }
        return file;
    }

    const source = await decodeImage(file);
    const sourceWidth = source.width || source.naturalWidth;
    const sourceHeight = source.height || source.naturalHeight;
    if (!sourceWidth || !sourceHeight) {
        if (source.close) source.close();
        throw new Error('Unable to read that image. Please try another file.');
    }

    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        if (source.close) source.close();
        throw new Error('Your browser could not process that image. Please try another file.');
    }
    // Fill white so transparent PNGs do not turn black in the JPEG.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    if (source.close) source.close();

    let blob = await canvasToBlob(canvas, IMAGE_QUALITY);
    if (!blob) {
        throw new Error('Your browser could not process that image. Please try another file.');
    }
    if (blob.size > 900 * 1024) {
        blob = await canvasToBlob(canvas, 0.7) || blob;
    }

    const baseName = String(file.name || 'photo').replace(/\.[^.]+$/, '');
    return new File([blob], baseName + '.jpg', { type: 'image/jpeg' });
}

document.getElementById('itemImage').addEventListener('change', async function (e) {
    const file = e.target.files[0];
    const token = ++compressionToken;
    clearImagePreview();
    selectedFile = null;
    compressedFile = null;

    if (!file) return;

    if (!/^image\/(?:jpeg|png|webp|gif)$/i.test(file.type)) {
        alert('Please choose a JPG, PNG, WebP, or GIF image.');
        this.value = '';
        return;
    }
    if (file.size > MAX_ORIGINAL_BYTES) {
        alert('Please choose an image smaller than 15MB.');
        this.value = '';
        return;
    }

    selectedFile = file;
    showImagePreview(file);
    compressing = true;

    try {
        const compressed = await compressImage(file);
        if (token !== compressionToken) return;
        compressedFile = compressed;
        showImagePreview(compressedFile);
    } catch (err) {
        if (token !== compressionToken) return;
        selectedFile = null;
        compressedFile = null;
        clearImagePreview();
        this.value = '';
        alert(err && err.message ? err.message : 'Unable to process that image.');
    } finally {
        if (token === compressionToken) compressing = false;
    }
});

document.getElementById('reportModal').addEventListener('click', function (e) { if (e.target === this) closeReportModal(); });
document.getElementById('detailsModal').addEventListener('click', function (e) { if (e.target === this) closeDetailsModal(); });
document.getElementById('contactModal').addEventListener('click', function (e) { if (e.target === this) closeContactModal(); });

// ---------- Item details and contact ----------
function showItemDetails(item) {
    currentItem = item;
    const detailsContent = document.getElementById('detailsContent');
    const hasImage = item.image_path && item.image_path !== 'null' && item.image_path !== '';
    const badgeClass = item.item_type === 'lost' ? 'lost' : 'found';
    const badgeIcon = item.item_type === 'lost' ? 'fa-search' : 'fa-box-open';
    const atSso = isAtSso(item);

    const imageHtml = hasImage
        ? `<img src="${escapeHtml(item.image_path)}" class="details-image" alt="${escapeHtml(item.item_name)}">`
        : `<div class="details-image-placeholder"><i class="fas ${badgeIcon}"></i></div>`;

    const holderRow = item.item_type === 'found'
        ? `<div class="detail-row">
                <div class="detail-label">Item is:</div>
                <div class="detail-value">${atSso ? 'At the SSO Office' : 'With the finder'}</div>
            </div>`
        : '';

    const contactRow = atSso
        ? `<div class="detail-row">
                <div class="detail-label">Claim at:</div>
                <div class="detail-value">SSO Office / Lost and Found (${escapeHtml(SSO_EMAIL)})</div>
            </div>`
        : `<div class="detail-row">
                <div class="detail-label">Contact:</div>
                <div class="detail-value">${item.contact_email ? escapeHtml(item.contact_email) : 'Not provided'}</div>
            </div>`;

    detailsContent.innerHTML = `
        ${imageHtml}
        <div class="details-body">
            <div class="details-header">
                <h3>${escapeHtml(item.item_name)}</h3>
                <span class="details-badge ${badgeClass}">${item.item_type === 'lost' ? 'LOST' : 'FOUND'}</span>
            </div>
            <div class="details-info">
                <div class="detail-row">
                    <div class="detail-label">Category:</div>
                    <div class="detail-value">${escapeHtml(item.category || 'Uncategorized')}</div>
                </div>
                <div class="detail-row">
                    <div class="detail-label">Location:</div>
                    <div class="detail-value"><i class="fas fa-map-marker-alt" style="color:#800000;"></i> ${escapeHtml(item.location)}</div>
                </div>
                <div class="detail-row">
                    <div class="detail-label">Reported:</div>
                    <div class="detail-value"><i class="far fa-clock"></i> ${getTimeAgo(item.created_at)}</div>
                </div>
                ${holderRow}
                ${contactRow}
                <div class="detail-description">
                    <strong><i class="fas fa-align-left"></i> Description</strong>
                    ${escapeHtml(item.description)}
                </div>
            </div>
            <button class="contact-btn" onclick="showContactModal()">
                <i class="fas fa-envelope"></i> ${escapeHtml(contactButtonText(item))}
            </button>
        </div>
    `;
    document.getElementById('detailsModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function emailBox(label, email, subject) {
    return `
        <div class="contact-email">
            <div class="contact-label">${escapeHtml(label)}</div>
            <a href="mailto:${escapeHtml(email)}?subject=${encodeURIComponent(subject)}">${escapeHtml(email)}</a>
        </div>
    `;
}

function showContactModal() {
    if (!currentItem) return;
    const item = currentItem;
    const subject = 'CIT-FIND: ' + item.item_name;
    const contactContent = document.getElementById('contactContent');

    let intro;
    let boxes;
    let hint = '';

    if (isAtSso(item)) {
        intro = 'This item was handed over to the SSO. Contact them to claim it:';
        boxes = emailBox('Student Success Office / Lost and Found Section', SSO_EMAIL, subject)
            + emailBox('Safety and Security Department', SSD_EMAIL, subject);
    } else {
        intro = item.item_type === 'lost'
            ? 'Contact the owner who reported this item:'
            : 'Contact the finder of this item:';
        boxes = item.contact_email
            ? emailBox(item.item_type === 'lost' ? 'Owner' : 'Finder', item.contact_email, subject)
            : '<div class="contact-email">Not provided</div>';
        if (item.item_type === 'found') {
            hint = 'Before claiming, be ready to describe something only the owner would know.';
        }
    }

    contactContent.innerHTML = `
        <div style="text-align:center; padding:20px; font-family: 'PT Sans', sans-serif;">
            <i class="fas fa-envelope" style="font-size:48px; color:#800000; margin-bottom:15px;"></i>
            <h3 style="color:#800000; margin-bottom:10px; font-family: 'PT Sans', sans-serif;">${escapeHtml(item.item_name)}</h3>
            <p style="color:#666; margin-bottom:20px; font-family: 'PT Sans', sans-serif;">${escapeHtml(intro)}</p>
            ${boxes}
            ${hint ? `<p class="contact-hint">${escapeHtml(hint)}</p>` : ''}
            <button onclick="closeContactModal();" style="padding:10px 30px; background:#800000; color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600; margin-top:10px; font-family: 'PT Sans', sans-serif;">
                Close
            </button>
        </div>
    `;
    document.getElementById('contactModal').classList.add('active');
}

function closeDetailsModal() {
    document.getElementById('detailsModal').classList.remove('active');
    // Keep the page locked while the terms box is still showing.
    const terms = document.getElementById('termsModal');
    if (!terms || !terms.classList.contains('open')) document.body.style.overflow = 'auto';
    currentItem = null;
}

function closeContactModal() {
    document.getElementById('contactModal').classList.remove('active');
}

// ---------- Images and cache ----------
function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
    });
}

function cloudinaryThumb(url, width, height) {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
    return url.replace(
        '/upload/',
        `/upload/w_${width},h_${height},c_fill,q_auto,f_auto/`
    );
}

function readItemsCache() {
    try {
        const raw = sessionStorage.getItem(ITEMS_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.items)) return null;
        if (Date.now() - Number(parsed.ts || 0) > ITEMS_CACHE_MAX_AGE) return null;
        return parsed.items;
    } catch {
        return null;
    }
}

function writeItemsCache(items) {
    try {
        sessionStorage.setItem(
            ITEMS_CACHE_KEY,
            JSON.stringify({ ts: Date.now(), items })
        );
    } catch {
        // Ignore private-mode / quota errors.
    }
}

function markItemsFresh() {
    try {
        sessionStorage.setItem(ITEMS_FRESH_KEY, String(Date.now()));
    } catch {
        // Ignore private-mode / quota errors.
    }
}

function consumeFreshFlag() {
    try {
        const ts = Number(sessionStorage.getItem(ITEMS_FRESH_KEY) || 0);
        if (!ts) return false;
        sessionStorage.removeItem(ITEMS_FRESH_KEY);
        return Date.now() - ts < 2 * 60 * 1000;
    } catch {
        return false;
    }
}

// ---------- Submit ----------
document.getElementById('reportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const itemName = document.getElementById('itemName').value;
    const description = document.getElementById('description').value;
    const location = document.getElementById('location').value;
    const category = document.getElementById('category').value;
    const email = document.getElementById('email').value;
    const heldBy = itemType === 'found' ? document.getElementById('heldBy').value : 'finder';
    const needsEmail = !(itemType === 'found' && heldBy === 'sso');

    if (!itemName || !description || !location || (needsEmail && !email)) {
        alert('Please fill in all required fields');
        return;
    }

    if (compressing) {
        alert('Please wait for the photo to finish processing.');
        return;
    }

    const uploadFile = compressedFile || selectedFile;
    if (uploadFile && uploadFile.size > MAX_COMPRESSED_BYTES) {
        alert('Please choose an image smaller than 3MB.');
        return;
    }

    const submitBtn = document.querySelector('#reportForm .btn-large');
    submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    submitBtn.disabled = true;

    try {
        const imageData = uploadFile ? await readFileAsDataUrl(uploadFile) : null;
        const response = await fetch('/api/items', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                item_name: itemName,
                description,
                location,
                category,
                item_type: itemType,
                held_by: heldBy,
                email: needsEmail ? email : '',
                image_data: imageData,
            }),
        });
        const result = await response.json();
        if (result.success) {
            const savedType = result.item_type || itemType;
            const savedHeldBy = result.held_by || heldBy;
            const newItem = {
                item_id: result.item_id,
                item_name: itemName,
                description,
                location,
                category: result.category || category,
                item_type: savedType,
                held_by: savedHeldBy,
                image_path: result.image_path || null,
                // The email is hidden when the item is at the SSO.
                contact_email: savedType === 'found' && savedHeldBy === 'sso' ? null : email,
                created_at: new Date().toISOString(),
            };
            closeReportModal();
            showToast('Item reported successfully!', 'Your report is now listed.');
            // Show the new item immediately instead of waiting for a full reload.
            loadedItems.unshift(newItem);
            writeItemsCache(loadedItems);
            markItemsFresh();
            renderItems(document.getElementById('searchInput').value);
        } else {
            alert('Error: ' + (result.message || 'Unable to submit'));
        }
    } catch {
        alert('Error submitting report');
    } finally {
        submitBtn.innerHTML = 'Submit Report';
        submitBtn.disabled = false;
    }
});

// ---------- Load and render ----------
let loadedItems = [];

async function loadItems() {
    const container = document.getElementById('itemsContainer');

    // Paint cached items immediately, then refresh in the background.
    if (!loadedItems.length) {
        const cached = readItemsCache();
        if (cached && cached.length) {
            loadedItems = cached;
            renderItems(document.getElementById('searchInput').value);
        }
    }

    if (!loadedItems.length) {
        container.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading items...</div>';
    }

    try {
        // After an upload, bypass the short edge cache once so the
        // uploader's fresh item is never hidden by a stale list.
        const url = consumeFreshFlag()
            ? `/api/items?fresh=${Date.now()}`
            : '/api/items';
        const response = await fetch(url, { credentials: 'same-origin' });
        const items = await response.json();
        if (!response.ok) {
            throw new Error(items.message || 'Unable to load items');
        }
        loadedItems = Array.isArray(items) ? items : [];
        writeItemsCache(loadedItems);
        renderItems(document.getElementById('searchInput').value);
    } catch (error) {
        console.error('Error loading items:', error);
        if (!loadedItems.length) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle"></i><h3>Error loading items</h3><p>' + escapeHtml(error.message || 'Please try again.') + '</p></div>';
        }
    }
}

function showMoreItems() {
    visibleItemCount += ITEMS_PAGE_SIZE;
    renderItems(document.getElementById('searchInput').value);
}

function renderItems(query) {
    const container = document.getElementById('itemsContainer');
    const q = String(query || '').trim().toLowerCase();

    const matches = loadedItems.filter((item) => {
        if (!q) return true;
        return [
            item.item_name,
            item.description,
            item.category,
            item.location,
        ].some((value) => String(value || '').toLowerCase().includes(q));
    });

    if (matches.length === 0) {
        if (q) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-search"></i><h3>No matching items</h3><p>Try different keywords, or report the item yourself.</p><button class="btn-submit" onclick="openReportModal()">Report an Item</button></div>';
        } else {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-inbox"></i><h3>No Items Yet</h3><p>Be the first to report an item!</p><button class="btn-submit" onclick="openReportModal()">Report an Item</button></div>';
        }
        return;
    }

    const visible = q ? matches : matches.slice(0, visibleItemCount);
    const remaining = matches.length - visible.length;

    container.innerHTML = '<div class="items-grid">' + visible.map((item) => {
        const description = String(item.description || '');
        const hasImage = item.image_path && item.image_path !== 'null' && item.image_path !== '';
        const thumb = hasImage ? cloudinaryThumb(item.image_path, 400, 300) : '';
        const thumb2x = hasImage ? cloudinaryThumb(item.image_path, 800, 600) : '';
        const srcset = thumb2x && thumb2x !== thumb
            ? ` srcset="${escapeHtml(thumb)} 1x, ${escapeHtml(thumb2x)} 2x"`
            : '';
        const holderLine = item.item_type === 'found'
            ? (isAtSso(item)
                ? '<div class="item-holder"><i class="fas fa-building"></i> At the SSO Office</div>'
                : '<div class="item-holder"><i class="fas fa-user"></i> With the finder</div>')
            : '';
        return `
            <div class="item-card" data-item-id="${escapeHtml(String(item.item_id))}">
                <div class="item-image">
                    ${hasImage
                        ? `<img src="${escapeHtml(thumb)}"${srcset} alt="${escapeHtml(item.item_name)}" loading="lazy" decoding="async">`
                        : `<i class="fas fa-${item.item_type === 'lost' ? 'search' : 'box-open'} fa-3x"></i>`
                    }
                    <span class="item-badge badge-${escapeHtml(item.item_type)}">${item.item_type === 'lost' ? 'LOST' : 'FOUND'}</span>
                </div>
                <div class="item-content">
                    <h3 class="item-title">${escapeHtml(item.item_name)}</h3>
                    <div class="item-category"><i class="fas fa-tag"></i> ${escapeHtml(item.category || 'Uncategorized')}</div>
                    <p class="item-description">${escapeHtml(description.substring(0, 100))}${description.length > 100 ? '...' : ''}</p>
                    <div class="item-location"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(item.location)}</div>
                    ${holderLine}
                    <div class="item-time"><i class="far fa-clock"></i> ${getTimeAgo(item.created_at)}</div>
                </div>
            </div>
        `;
    }).join('') + '</div>' + (remaining > 0
        ? `<div class="load-more-wrap"><button type="button" class="btn-submit" onclick="showMoreItems()">Show ${Math.min(ITEMS_PAGE_SIZE, remaining)} more (${remaining} remaining)</button></div>`
        : '');
}

document.getElementById('itemsContainer').addEventListener('click', function (e) {
    const card = e.target.closest('.item-card');
    if (!card) return;
    const id = card.getAttribute('data-item-id');
    const item = loadedItems.find((it) => String(it.item_id) === id);
    if (item) showItemDetails(item);
});

function searchItems() {
    renderItems(document.getElementById('searchInput').value);
}

document.getElementById('searchInput').addEventListener('keypress', function (e) {
    if (e.key === 'Enter') searchItems();
});

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
        closeDetailsModal();
        closeContactModal();
        closeReportModal();
    }
});

// Start loading items immediately; auth can resolve in parallel.
loadItems();

(async () => {
    currentUser = await getCurrentUser();
    if (currentUser && currentUser.user_type === 'admin') {
        document.getElementById('userFullname').innerHTML = `<i class="fas fa-user-circle"></i> ${escapeHtml(currentUser.fullname)}`;
        document.getElementById('userMenu').style.display = 'flex';
        document.getElementById('adminLink').style.display = 'inline-block';
        document.getElementById('email').value = currentUser.email || '';
    } else {
        currentUser = null;
    }
})();