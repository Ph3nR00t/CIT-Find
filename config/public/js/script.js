let itemType = 'found';
        let selectedFile = null;
        let currentItem = null;
        let currentUser = null;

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
            document.getElementById('imagePreview').style.display = 'none';
            itemType = 'found';
            document.getElementById('foundBtn').classList.add('active-found');
            document.getElementById('lostBtn').classList.remove('active-lost');
        }

        document.getElementById('itemImage').addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                selectedFile = file;
                const reader = new FileReader();
                reader.onload = function(ev) {
                    document.getElementById('previewImg').src = ev.target.result;
                    document.getElementById('imagePreview').style.display = 'block';
                };
                reader.readAsDataURL(file);
            }
        });

        document.getElementById('reportModal').addEventListener('click', function(e) { if (e.target === this) closeReportModal(); });
        document.getElementById('detailsModal').addEventListener('click', function(e) { if (e.target === this) closeDetailsModal(); });
        document.getElementById('contactModal').addEventListener('click', function(e) { if (e.target === this) closeContactModal(); });

        function showItemDetails(item) {
            currentItem = item;
            const detailsContent = document.getElementById('detailsContent');
            const hasImage = item.image_path && item.image_path !== 'null' && item.image_path !== '';
            const badgeClass = item.item_type === 'lost' ? 'lost' : 'found';
            const badgeIcon = item.item_type === 'lost' ? 'fa-search' : 'fa-box-open';

            const imageHtml = hasImage
                ? `<img src="${escapeHtml(item.image_path)}" class="details-image" alt="${escapeHtml(item.item_name)}">`
                : `<div class="details-image-placeholder"><i class="fas ${badgeIcon}"></i></div>`;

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
                        <div class="detail-row">
                            <div class="detail-label">Contact:</div>
                            <div class="detail-value">${item.contact_email ? escapeHtml(item.contact_email) : 'Not provided'}</div>
                        </div>
                        <div class="detail-description">
                            <strong><i class="fas fa-align-left"></i> Description</strong>
                            ${escapeHtml(item.description)}
                        </div>
                    </div>
                    <button class="contact-btn" onclick="showContactModal()">
                        <i class="fas fa-envelope"></i> Contact Owner
                    </button>
                </div>
            `;
            document.getElementById('detailsModal').classList.add('active');
            document.body.style.overflow = 'hidden';
        }

        function showContactModal() {
            if (!currentItem) return;
            const contactContent = document.getElementById('contactContent');
            const contactEmail = currentItem.contact_email || 'Not provided';
            contactContent.innerHTML = `
                <div style="text-align:center; padding:20px; font-family: 'PT Sans', sans-serif;">
                    <i class="fas fa-envelope" style="font-size:48px; color:#800000; margin-bottom:15px;"></i>
                    <h3 style="color:#800000; margin-bottom:10px; font-family: 'PT Sans', sans-serif;">${escapeHtml(currentItem.item_name)}</h3>
                    <p style="color:#666; margin-bottom:20px; font-family: 'PT Sans', sans-serif;">Contact the person who reported this item:</p>
                    <div class="contact-email">
                        <a href="mailto:${escapeHtml(contactEmail)}">${escapeHtml(contactEmail)}</a>
                    </div>
                    <button onclick="closeContactModal();" style="padding:10px 30px; background:#800000; color:white; border:none; border-radius:8px; cursor:pointer; font-weight:600; margin-top:10px; font-family: 'PT Sans', sans-serif;">
                        Close
                    </button>
                </div>
            `;
            document.getElementById('contactModal').classList.add('active');
        }

        function closeDetailsModal() {
            document.getElementById('detailsModal').classList.remove('active');
            document.body.style.overflow = 'auto';
            currentItem = null;
        }

        function closeContactModal() {
            document.getElementById('contactModal').classList.remove('active');
        }

        function readFileAsDataUrl(file) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(new Error('Failed to read image file'));
                reader.readAsDataURL(file);
            });
        }

        document.getElementById('reportForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const itemName = document.getElementById('itemName').value;
            const description = document.getElementById('description').value;
            const location = document.getElementById('location').value;
            const category = document.getElementById('category').value;
            const email = document.getElementById('email').value;

            if (!itemName || !description || !location || !email) {
                alert('Please fill in all required fields');
                return;
            }

            if (selectedFile && selectedFile.size > 3 * 1024 * 1024) {
                alert('Please choose an image smaller than 3MB.');
                return;
            }

            const submitBtn = document.querySelector('#reportForm .btn-large');
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
            submitBtn.disabled = true;

            try {
                const imageData = selectedFile ? await readFileAsDataUrl(selectedFile) : null;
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
                        email,
                        image_data: imageData,
                    }),
                });
                const result = await response.json();
                if (result.success) {
                    closeReportModal();
                    showToast('Item reported successfully!', 'Your report is now listed.');
                    loadItems();
                }else {
                    alert('Error: ' + (result.message || 'Unable to submit'));
                }
            } catch {
                alert('Error submitting report');
            } finally {
                submitBtn.innerHTML = 'Submit Report';
                submitBtn.disabled = false;
            }
        });

        let loadedItems = [];

        async function loadItems() {
            const container = document.getElementById('itemsContainer');
            container.innerHTML = '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading items...</div>';

            try {
                const response = await fetch('/api/items', { credentials: 'same-origin' });
                const items = await response.json();
                if (!response.ok) {
                    throw new Error(items.message || 'Unable to load items');
                }
                loadedItems = Array.isArray(items) ? items : [];
                renderItems(document.getElementById('searchInput').value);
            } catch (error) {
                console.error('Error loading items:', error);
                container.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle"></i><h3>Error loading items</h3></div>';
            }
        }

        function renderItems(query) {
            const container = document.getElementById('itemsContainer');
            const q = String(query || '').trim().toLowerCase();

            const results = loadedItems
                .map((item, idx) => ({ item, idx }))
                .filter(({ item }) => {
                    if (!q) return true;
                    return [
                        item.item_name,
                        item.description,
                        item.category,
                        item.location,
                    ].some((value) => String(value || '').toLowerCase().includes(q));
                });

            if (results.length === 0) {
                if (q) {
                    container.innerHTML = '<div class="empty-state"><i class="fas fa-search"></i><h3>No matching items</h3><p>Be the first to report an item!</p><button class="btn-submit" onclick="openReportModal()">Report an Item</button></div>';
                } else {
                    container.innerHTML = '<div class="empty-state"><i class="fas fa-inbox"></i><h3>No Items Yet</h3><p>Be the first to report an item!</p><button class="btn-submit" onclick="openReportModal()">Report an Item</button></div>';
                }
                return;
            }

            container.innerHTML = '<div class="items-grid">' + results.map(({ item, idx }) => {
                const description = String(item.description || '');
                return `
                    <div class="item-card" onclick="showItemDetails(loadedItems[${idx}])">
                        <div class="item-image">
                            ${item.image_path && item.image_path !== 'null' && item.image_path !== ''
                                ? `<img src="${escapeHtml(item.image_path)}" alt="${escapeHtml(item.item_name)}">`
                                : `<i class="fas fa-${item.item_type === 'lost' ? 'search' : 'box-open'} fa-3x"></i>`
                            }
                            <span class="item-badge badge-${escapeHtml(item.item_type)}">${item.item_type === 'lost' ? 'LOST' : 'FOUND'}</span>
                        </div>
                        <div class="item-content">
                            <h3 class="item-title">${escapeHtml(item.item_name)}</h3>
                            <div class="item-category"><i class="fas fa-tag"></i> ${escapeHtml(item.category || 'Uncategorized')}</div>
                            <p class="item-description">${escapeHtml(description.substring(0, 100))}${description.length > 100 ? '...' : ''}</p>
                            <div class="item-location"><i class="fas fa-map-marker-alt"></i> ${escapeHtml(item.location)}</div>
                            <div class="item-time"><i class="far fa-clock"></i> ${getTimeAgo(item.created_at)}</div>
                        </div>
                    </div>
                `;
            }).join('') + '</div>';
        }

        function searchItems() {
            renderItems(document.getElementById('searchInput').value);
        }

        document.getElementById('searchInput').addEventListener('keypress', function(e) {
            if (e.key === 'Enter') searchItems();
        });

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                closeDetailsModal();
                closeContactModal();
                closeReportModal();
            }
        });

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
            loadItems();
        })();