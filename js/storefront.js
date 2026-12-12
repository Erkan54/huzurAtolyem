/* Local shopping bag. Order requests are completed through the existing WhatsApp line. */
(() => {
    const BAG_KEY = 'huzur_shopping_bag';
    const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });
    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    const priceValue = value => {
        if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
        const text = String(value || '').trim();
        if (!text || /sor|fiyat/i.test(text) || !/\d/.test(text)) return null;
        const numeric = text.replace(/[^\d.,]/g, '');
        const normalized = numeric.includes(',') ? numeric.replace(/\./g, '').replace(',', '.') : numeric.replace(/\.(?=\d{3}(?:\D|$))/g, '');
        const amount = Number(normalized);
        return Number.isFinite(amount) && amount >= 0 ? amount : null;
    };
    const icon = name => {
        const paths = {
            bag: '<path d="M6 7h12l2 14H4L6 7Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
            home: '<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z"/>',
            grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
            chat: '<path d="M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.8L3 21l1.3-5a9 9 0 1 1 16.7-4.5Z"/><path d="M8 11h8m-8 4h5"/>'
        };
        return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">${paths[name]}</svg>`;
    };
    let bag = [];
    try {
        const stored = JSON.parse(localStorage.getItem(BAG_KEY) || '[]');
        if (Array.isArray(stored)) {
            const quantities = new Map();
            stored.filter(item => item && typeof item.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0).forEach(item => {
                quantities.set(item.id, Math.min(99, (quantities.get(item.id) || 0) + item.quantity));
            });
            bag = Array.from(quantities, ([id, quantity]) => ({ id, quantity }));
        }
    } catch { /* The shopping bag still works in memory when storage is unavailable. */ }
    const products = () => getStoredProducts().filter(product => product.active !== false);
    const items = () => bag.map(item => ({ ...item, product: products().find(product => product.id === item.id) })).filter(item => item.product && priceValue(item.product.price) !== null);
    let dialog;
    let toastTimer;

    function save() {
        try { localStorage.setItem(BAG_KEY, JSON.stringify(bag)); } catch { /* Keep the current bag in memory. */ }
        renderBag();
    }

    function renderBag(focusAction) {
        if (!dialog) return;
        const entries = items();
        const count = entries.reduce((total, item) => total + item.quantity, 0);
        document.querySelectorAll('[data-cart-count]').forEach(el => { el.textContent = count; });
        document.querySelectorAll('[data-open-cart]').forEach(el => el.setAttribute('aria-label', `Sepetim, ${count} ürün`));
        const container = dialog.querySelector('.cart-items');
        container.innerHTML = entries.length ? entries.map(({ product, quantity }) => `
            <article class="cart-item">
                <a href="${escapeHTML(product.pageUrl || `urun.html?id=${encodeURIComponent(product.id)}`)}" tabindex="-1" aria-hidden="true"><img src="${escapeHTML(product.image)}" alt="" width="76" height="90"></a>
                <div>
                    <a class="cart-item-title" href="${escapeHTML(product.pageUrl || `urun.html?id=${encodeURIComponent(product.id)}`)}">${escapeHTML(product.title)}</a>
                    <span class="cart-item-price">${money.format(priceValue(product.price) * quantity)}</span>
                    <div class="cart-item-controls">
                        <div class="cart-quantity" role="group" aria-label="${escapeHTML(product.title)} adet">
                            <button type="button" data-bag-action="decrease" data-id="${escapeHTML(product.id)}" aria-label="${escapeHTML(product.title)} adedini azalt" ${quantity === 1 ? 'disabled' : ''}>−</button>
                            <span>${quantity}</span>
                            <button type="button" data-bag-action="increase" data-id="${escapeHTML(product.id)}" aria-label="${escapeHTML(product.title)} adedini artır" ${quantity === 99 ? 'disabled' : ''}>+</button>
                        </div>
                        <button type="button" class="cart-remove" data-bag-action="remove" data-id="${escapeHTML(product.id)}" aria-label="${escapeHTML(product.title)} ürününü sepetten çıkar">Kaldır</button>
                    </div>
                </div>
            </article>`).join('') : `<div class="cart-empty">${icon('bag')}<h3>Sepetiniz sizi bekliyor.</h3><p>Evinize yakışacak el emeği parçaları keşfedin.</p><a href="urunler.html" class="store-button">Ürünleri keşfet</a></div>`;
        const total = entries.reduce((sum, item) => sum + priceValue(item.product.price) * item.quantity, 0);
        dialog.querySelector('.cart-summary').hidden = !entries.length;
        dialog.querySelector('[data-bag-total]').textContent = money.format(total);
        const message = ['Merhaba, aşağıdaki ürünler için sipariş talebi oluşturmak istiyorum:', '', ...entries.map(({ product, quantity }) => `${quantity} × ${product.title} [${productCode(product)}] — ${money.format(priceValue(product.price) * quantity)}`), '', `Ürünler toplamı: ${money.format(total)}`, 'Stok, kargo ücreti, teslimat ve ödeme bilgilerini paylaşabilir misiniz?'].join('\n');
        dialog.querySelector('.cart-checkout').href = `https://wa.me/905337009454?text=${encodeURIComponent(message)}`;
        if (focusAction) {
            const target = Array.from(dialog.querySelectorAll('[data-bag-action]')).find(el => el.dataset.id === focusAction.id && el.dataset.bagAction === focusAction.action && !el.disabled);
            (target || dialog.querySelector('.cart-close')).focus({ preventScroll: true });
        }
    }

    function openBag() {
        renderBag();
        if (!dialog.open) dialog.showModal();
        document.querySelector('.store-toast').hidden = true;
    }

    function add(id) {
        const product = products().find(item => item.id === id);
        if (!product || priceValue(product.price) === null) return;
        const existing = bag.find(item => item.id === id);
        if (existing) existing.quantity = Math.min(99, existing.quantity + 1);
        else bag.push({ id, quantity: 1 });
        save();
        const toast = document.querySelector('.store-toast');
        toast.querySelector('[role="status"]').textContent = 'Ürün sepetinize eklendi.';
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
    }

    function setupDetail(product) {
        const actions = document.querySelector('.product-actions-group');
        if (!actions || !product) return;
        let number = document.querySelector('.product-info-col .product-number');
        if (!number) {
            number = document.createElement('span');
            number.className = 'product-number';
            document.querySelector('.product-main-title')?.before(number);
        }
        number.textContent = `Ürün No: ${productCode(product)}`;
        const price = document.querySelector('.product-info-col .current-price');
        if (price) price.textContent = product.price || 'Fiyat Sorunuz';
        let button = document.querySelector('.detail-cart-action');
        if (priceValue(product.price) === null || product.active === false) {
            if (button) button.remove();
            return;
        }
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn-add-cart detail-cart-action';
            button.innerHTML = `${icon('bag')}<span>Sepete ekle</span>`;
            actions.before(button);
        }
        button.dataset.addCart = product.id;
    }

    window.HuzurStore = { priceValue, money, escapeHTML, icon, setupDetail };

    document.addEventListener('DOMContentLoaded', () => {
        document.body.insertAdjacentHTML('beforeend', `
            <dialog id="storeCartDialog" class="store-cart-dialog" aria-labelledby="cartDialogTitle">
                <div class="cart-dialog-header"><h2 id="cartDialogTitle">Sepetim</h2><button type="button" class="cart-close" data-close-cart aria-label="Sepeti kapat" autofocus>×</button></div>
                <div class="cart-items"></div>
                <div class="cart-summary" hidden>
                    <div class="cart-total"><span>Ürünler toplamı</span><strong data-bag-total></strong></div>
                    <p>Talebinizi WhatsApp üzerinden iletin. Stok durumu, kargo ücreti, teslimat ve ödeme bilgileri atölyemiz tarafından teyit edilir.</p>
                    <a class="store-button cart-checkout" target="_blank" rel="noopener noreferrer">WhatsApp ile sipariş talebi gönder</a>
                    <button type="button" class="cart-continue" data-close-cart>Alışverişe devam et</button>
                </div>
            </dialog>
            <nav class="store-mobile-nav" aria-label="Hızlı erişim">
                <a href="index.html">${icon('home')}<span>Ana Sayfa</span></a>
                <a href="urunler.html">${icon('grid')}<span>Mağaza</span></a>
                <a href="https://wa.me/905337009454" target="_blank" rel="noopener noreferrer">${icon('chat')}<span>Destek</span></a>
                <button type="button" data-open-cart aria-haspopup="dialog" aria-controls="storeCartDialog">${icon('bag')}<span>Sepetim</span><span class="cart-count" data-cart-count>0</span></button>
            </nav>
            <div class="store-toast" hidden><span role="status" aria-live="polite"></span><button type="button" data-open-cart>Sepeti gör</button></div>`);
        dialog = document.getElementById('storeCartDialog');
        const page = location.pathname.split('/').pop() || 'index.html';
        const activeLink = document.querySelector(`.store-mobile-nav a[href="${page}"]`);
        if (activeLink) { activeLink.classList.add('is-active'); activeLink.setAttribute('aria-current', 'page'); }
        const category = new URLSearchParams(location.search).get('cat');
        if (page === 'urunler.html' && category) {
            const links = document.querySelectorAll('.store-categories a');
            links.forEach(link => link.classList.toggle('active-nav', link.getAttribute('href') === `urunler.html?cat=${category}`));
        }
        document.querySelectorAll('.menu-tab').forEach(button => button.setAttribute('aria-pressed', button.classList.contains('active')));
        const currentProduct = products().find(product => product.pageUrl === page);
        if (currentProduct) setupDetail(currentProduct);
        renderBag();

        document.addEventListener('click', event => {
            const target = event.target.closest('button');
            if (!target) return;
            if (target.hasAttribute('data-open-cart')) openBag();
            if (target.hasAttribute('data-close-cart')) dialog.close();
            if (target.hasAttribute('data-add-cart')) add(target.dataset.addCart);
            if (target.classList.contains('menu-tab')) {
                target.closest('.menu-tabs').querySelectorAll('.menu-tab').forEach(button => button.setAttribute('aria-pressed', button.classList.contains('active')));
            }
            if (target.dataset.bagAction) {
                const item = bag.find(item => item.id === target.dataset.id);
                if (!item) return;
                if (target.dataset.bagAction === 'remove') bag = bag.filter(entry => entry !== item);
                if (target.dataset.bagAction === 'increase') item.quantity = Math.min(99, item.quantity + 1);
                if (target.dataset.bagAction === 'decrease') item.quantity = Math.max(1, item.quantity - 1);
                save();
                renderBag({ id: target.dataset.id, action: target.dataset.bagAction });
            }
        });
        dialog.addEventListener('click', event => {
            if (event.target !== dialog) return;
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
        });
        window.addEventListener('storage', event => {
            if (event.key === BAG_KEY) {
                try {
                    const value = JSON.parse(event.newValue || '[]');
                    if (Array.isArray(value)) bag = value.filter(item => item && typeof item.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 99);
                } catch { /* Ignore invalid cross-tab data. */ }
            }
            if (event.key === BAG_KEY || event.key === 'huzur_custom_products') renderBag();
        });
        document.addEventListener('huzur:products-updated', () => {
            renderBag();
            const updated = products().find(product => product.pageUrl === page);
            if (updated) setupDetail(updated);
        });
    });
})();
