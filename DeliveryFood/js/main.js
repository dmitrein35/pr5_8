const buttonAuth = document.querySelector('.button-auth');
const buttonOut = document.querySelector('.button-out');
const userName = document.querySelector('.user-name');
const modalAuth = document.querySelector('.modal-auth');
const closeAuth = document.querySelector('.close-auth');
const logInForm = document.querySelector('#logInForm');
const loginInput = document.querySelector('#login');
const passwordInput = document.querySelector('#password');

const cartButton = document.querySelector('#cart-button');
const cartButtonText = cartButton ? cartButton.querySelector('.button-text') : null;
const modalCart = document.querySelector('.modal-cart');
const modalDialogCart = modalCart ? modalCart.querySelector('.modal-dialog') : null;
const closeCart = modalCart ? modalCart.querySelector('.close') : null;
const modalBodyCart = modalCart ? modalCart.querySelector('.modal-body') : null;
const modalPricetag = modalCart ? modalCart.querySelector('.modal-pricetag') : null;
const buttonClearCart = modalCart ? modalCart.querySelector('.clear-cart') : null;
const buttonOrderCart = modalCart ? modalCart.querySelector('.button-primary') : null;
const addressHeaderInput = document.querySelector('.input-address');
const inputSearch = document.querySelector('.input-search');

const sectionRestaurants = document.querySelector('.restaurants');
const cardsRestaurants = document.querySelector('.cards-restaurants');
const sectionMenu = document.querySelector('.menu');
const cardsMenu = document.querySelector('.cards-menu');
const restaurantTitle = document.querySelector('.restaurant-title');
const restaurantInfo = document.querySelector('.restaurant-info');
const buttonBack = document.querySelector('.button-back');
const logo = document.querySelector('.logo');

const DB_NAME = 'DeliveryFoodDB';
const DB_VERSION = 1;
const ORDERS_STORE = 'orders';

const ORDER_STATUSES = {
  new: 'Нове',
  in_progress: 'Готується',
  done: 'Виконано',
};

let login = localStorage.getItem('login') || '';
let cart = [];
let allMenuCache = null;
let searchHighlightTimer = null;

function isAdmin() {
  return login.trim().toLowerCase() === 'admin';
}

function escapeHTML(str) {
  return String(str ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function openOrdersDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(ORDERS_STORE)) {
        const store = db.createObjectStore(ORDERS_STORE, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('login', 'login', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveOrderToDB(order) {
  const db = await openOrdersDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ORDERS_STORE, 'readwrite');
    const store = tx.objectStore(ORDERS_STORE);
    const request = store.add(order);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getOrdersFromDB(userLogin = '') {
  const db = await openOrdersDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ORDERS_STORE, 'readonly');
    const store = tx.objectStore(ORDERS_STORE);
    const request = store.getAll();

    request.onsuccess = () => {
      const rows = request.result || [];
      const filtered = userLogin ? rows.filter((r) => r.login === userLogin) : rows;
      resolve(filtered.sort((a, b) => b.id - a.id));
    };
    request.onerror = () => reject(request.error);
  });
}

async function updateOrderStatusInDB(orderId, status) {
  const db = await openOrdersDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ORDERS_STORE, 'readwrite');
    const store = tx.objectStore(ORDERS_STORE);
    const getReq = store.get(orderId);

    getReq.onsuccess = () => {
      const record = getReq.result;
      if (!record) {
        reject(new Error(`Замовлення #${orderId} не знайдено`));
        return;
      }
      record.status = status;
      const putReq = store.put(record);
      putReq.onsuccess = () => resolve(true);
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

async function deleteOrderFromDB(orderId) {
  const db = await openOrdersDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ORDERS_STORE, 'readwrite');
    const store = tx.objectStore(ORDERS_STORE);
    const request = store.delete(orderId);

    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

async function clearOrdersInDB() {
  const db = await openOrdersDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ORDERS_STORE, 'readwrite');
    const store = tx.objectStore(ORDERS_STORE);
    const request = store.clear();

    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

function normalizePhone(rawPhone) {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return `+38${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('380')) {
    return `+${digits}`;
  }
  return null;
}

const ordersButton = document.createElement('button');
ordersButton.type = 'button';
ordersButton.className = 'button button-orders';
ordersButton.textContent = 'Мої замовлення';
ordersButton.style.cssText = 'display: none; margin-right: 8px;';

if (cartButton && cartButton.parentElement) {
  cartButton.parentElement.insertBefore(ordersButton, cartButton);
}

const modalOrders = document.createElement('div');
modalOrders.className = 'modal modal-orders';
modalOrders.innerHTML = `
  <div class="modal-dialog" style="max-width: 780px;">
    <div class="modal-header">
      <h3 class="modal-title orders-modal-title">Мої замовлення</h3>
      <button type="button" class="close close-orders">&times;</button>
    </div>
    <div class="orders-summary" style="display: none; padding: 12px 24px; background: #fafafa; border-bottom: 1px solid #d9d9d9; gap: 16px; flex-wrap: wrap;"></div>
    <div class="modal-body orders-body" style="max-height: 60vh; overflow-y: auto;"></div>
    <div class="modal-footer" style="justify-content: space-between;">
      <div class="admin-footer-actions" style="display: none;">
        <button type="button" class="button clear-all-orders" style="background: #ff4d4f; color: #fff; border-color: #ff4d4f;">Очистити базу замовлень</button>
      </div>
      <div class="footer-buttons">
        <button type="button" class="button close-orders-btn">Закрити</button>
      </div>
    </div>
  </div>
`;
document.body.append(modalOrders);

const ordersModalTitle = modalOrders.querySelector('.orders-modal-title');
const ordersSummary = modalOrders.querySelector('.orders-summary');
const ordersBody = modalOrders.querySelector('.orders-body');
const adminFooterActions = modalOrders.querySelector('.admin-footer-actions');
const clearAllOrdersButton = modalOrders.querySelector('.clear-all-orders');

function renderSalesStats(orders) {
  if (!ordersSummary || !adminFooterActions) return;

  if (!isAdmin()) {
    ordersSummary.style.display = 'none';
    ordersSummary.innerHTML = '';
    adminFooterActions.style.display = 'none';
    return;
  }

  const totalOrders = orders.length;
  const totalRevenue = orders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
  const doneRevenue = orders
    .filter((o) => o.status === 'done')
    .reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
  const activeCount = orders.filter((o) => o.status !== 'done').length;

  ordersSummary.style.display = 'flex';
  ordersSummary.innerHTML = `
    <div style="font-size: 14px;"><strong>Замовлень:</strong> ${totalOrders}</div>
    <div style="font-size: 14px;"><strong>Активних:</strong> ${activeCount}</div>
    <div style="font-size: 14px;"><strong>Загальна сума:</strong> ${totalRevenue} ₴</div>
    <div style="font-size: 14px;"><strong>Виконано на:</strong> ${doneRevenue} ₴</div>
  `;
  adminFooterActions.style.display = totalOrders > 0 ? 'flex' : 'none';
}

async function renderOrdersModal() {
  if (!ordersBody) return;

  const adminMode = isAdmin();
  if (ordersModalTitle) {
    ordersModalTitle.textContent = adminMode
      ? 'Панель продажів (Адміністратор)'
      : 'Мої замовлення';
  }

  ordersBody.innerHTML = '<p>Завантаження замовлень...</p>';

  try {
    const orders = await getOrdersFromDB(adminMode ? '' : login);
    renderSalesStats(orders);

    if (orders.length === 0) {
      ordersBody.innerHTML = adminMode
        ? '<p>У базі ще немає замовлень.</p>'
        : '<p>Історія замовлень порожня.</p>';
      return;
    }

    ordersBody.innerHTML = orders
      .map((order) => {
        const itemsList = (order.items || [])
          .map((item) => `${escapeHTML(item.name)} × ${Number(item.count || 0)}`)
          .join(', ');
        const dateStr = order.createdAt
          ? new Date(order.createdAt).toLocaleString('uk-UA')
          : '';
        const currentStatus = order.status || 'new';
        const statusLabel = ORDER_STATUSES[currentStatus] || currentStatus;

        const adminControls = adminMode
          ? `
            <div style="display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap;">
              <label style="font-size: 13px;">
                Статус:
                <select class="order-status-select" data-id="${order.id}" style="margin-left: 4px; padding: 4px 8px;">
                  <option value="new" ${currentStatus === 'new' ? 'selected' : ''}>Нове</option>
                  <option value="in_progress" ${currentStatus === 'in_progress' ? 'selected' : ''}>Готується</option>
                  <option value="done" ${currentStatus === 'done' ? 'selected' : ''}>Виконано</option>
                </select>
              </label>
              <button type="button" class="button delete-order-btn" data-id="${order.id}" style="padding: 4px 10px; font-size: 13px;">Видалити</button>
            </div>
          `
          : `<div style="font-size: 13px; color: #595959; margin-top: 4px;"><strong>Статус:</strong> ${escapeHTML(statusLabel)}</div>`;

        return `
          <div style="border-bottom: 1px solid #d9d9d9; padding: 14px 0;">
            <div style="display: flex; justify-content: space-between; gap: 12px; margin-bottom: 6px;">
              <strong>Замовлення №${order.id}${adminMode ? ` · клієнт: ${escapeHTML(order.login || 'guest')}` : ''}</strong>
              <span style="color: #8c8c8c; font-size: 13px;">${escapeHTML(dateStr)}</span>
            </div>
            <div style="font-size: 14px; margin-bottom: 4px;"><strong>Телефон:</strong> ${escapeHTML(order.phone)}</div>
            <div style="font-size: 14px; margin-bottom: 4px;"><strong>Адреса:</strong> ${escapeHTML(order.address)}</div>
            ${order.comment ? `<div style="font-size: 14px; margin-bottom: 4px;"><strong>Коментар:</strong> ${escapeHTML(order.comment)}</div>` : ''}
            <div style="font-size: 14px; margin-bottom: 6px;"><strong>Склад:</strong> ${itemsList}</div>
            <div style="font-size: 15px;"><strong>Сума:</strong> ${Number(order.totalPrice || 0)} ₴</div>
            ${adminControls}
          </div>
        `;
      })
      .join('');
  } catch (error) {
    console.error(error);
    ordersBody.innerHTML = '<p>Не вдалося прочитати базу замовлень.</p>';
  }
}

function toggleModalOrders() {
  if (!login) {
    toggleModalAuth();
    return;
  }

  modalOrders.classList.toggle('is-open');
  if (modalOrders.classList.contains('is-open')) {
    renderOrdersModal();
    document.body.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = '';
  }
}

const toastBox = document.createElement('div');
toastBox.style.cssText = [
  'position: fixed',
  'right: 24px',
  'bottom: 24px',
  'z-index: 1200',
  'display: flex',
  'flex-direction: column',
  'gap: 8px',
  'pointer-events: none',
].join(';');
document.body.append(toastBox);

function showCartToast(productName) {
  const toast = document.createElement('div');
  toast.textContent = `✓ Додано у кошик: ${productName}`;
  toast.style.cssText = [
    'background: #262626',
    'color: #ffffff',
    'padding: 12px 18px',
    'border-radius: 6px',
    'font-size: 15px',
    'box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2)',
    'opacity: 0',
    'transform: translateY(12px)',
    'transition: opacity 0.25s ease, transform 0.25s ease',
  ].join(';');

  toastBox.append(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(12px)';
    setTimeout(() => toast.remove(), 250);
  }, 1800);
}

function animateAddButton(button) {
  if (!button) return;
  const textSpan = button.querySelector('.button-cart-text');
  if (!textSpan) return;

  if (button._resetTimer) {
    clearTimeout(button._resetTimer);
  }

  textSpan.textContent = 'Додано ✓';
  button.style.backgroundColor = '#52c41a';
  button.style.borderColor = '#52c41a';
  button.style.color = '#ffffff';
  button.style.transform = 'scale(0.96)';

  setTimeout(() => {
    button.style.transform = 'scale(1)';
  }, 120);

  button._resetTimer = setTimeout(() => {
    textSpan.textContent = 'У кошик';
    button.style.backgroundColor = '';
    button.style.borderColor = '';
    button.style.color = '';
  }, 1000);
}

function updateCartButtonBadge(animate = false) {
  if (!cartButtonText) return;
  const totalCount = cart.reduce((sum, item) => sum + item.count, 0);
  cartButtonText.textContent = totalCount > 0 ? `Кошик (${totalCount})` : 'Кошик';

  if (animate && cartButton && cartButton.animate) {
    cartButton.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.12)' },
        { transform: 'scale(1)' },
      ],
      { duration: 260, easing: 'ease-out' }
    );
  }
}

const checkoutBlock = document.createElement('form');
checkoutBlock.className = 'checkout-form hide';
checkoutBlock.style.cssText = 'margin-top: 20px; padding-top: 20px; border-top: 1px solid #d9d9d9;';
checkoutBlock.innerHTML = `
  <h4 style="margin: 0 0 14px; font-size: 20px;">Дані для оформлення замовлення</h4>
  <div style="display: flex; flex-direction: column; gap: 12px; margin-bottom: 16px;">
    <label style="display: flex; flex-direction: column; gap: 4px; font-size: 14px;">
      <span>Телефон для зв'язку *</span>
      <input type="tel" class="input checkout-phone" placeholder="+380 (XX) XXX-XX-XX" style="width: 100%; padding-left: 12px;" />
    </label>
    <label style="display: flex; flex-direction: column; gap: 4px; font-size: 14px;">
      <span>Адреса доставки *</span>
      <input type="text" class="input checkout-address" placeholder="Вулиця, будинок, квартира" style="width: 100%; padding-left: 12px;" />
    </label>
    <label style="display: flex; flex-direction: column; gap: 4px; font-size: 14px;">
      <span>Коментар до замовлення</span>
      <input type="text" class="input checkout-comment" placeholder="Під'їзд, домофон, побажання" style="width: 100%; padding-left: 12px;" />
    </label>
  </div>
  <div style="display: flex; gap: 10px; justify-content: flex-end;">
    <button type="button" class="button checkout-cancel">Назад до кошика</button>
    <button type="submit" class="button button-primary checkout-submit" style="margin-right: 0;">Підтвердити замовлення</button>
  </div>
`;

if (modalDialogCart) {
  modalDialogCart.append(checkoutBlock);
}

const checkoutPhone = checkoutBlock.querySelector('.checkout-phone');
const checkoutAddress = checkoutBlock.querySelector('.checkout-address');
const checkoutComment = checkoutBlock.querySelector('.checkout-comment');
const checkoutCancel = checkoutBlock.querySelector('.checkout-cancel');

function getCartKey() {
  return `deliveryFoodCart_${login || 'guest'}`;
}

function saveCart() {
  localStorage.setItem(getCartKey(), JSON.stringify(cart));
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(getCartKey()));
    cart = Array.isArray(saved) ? saved : [];
  } catch (error) {
    cart = [];
  }
  updateCartButtonBadge(false);
}

async function getData(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Помилка запиту до ${url}: статус ${response.status}`);
  }
  return await response.json();
}

function showRestaurants() {
  if (sectionMenu) sectionMenu.classList.add('hide');
  if (sectionRestaurants) sectionRestaurants.classList.remove('hide');
}

function highlightInvalidSearch() {
  if (!inputSearch) return;

  inputSearch.style.borderColor = 'red';
  inputSearch.style.boxShadow = '0 0 0 2px rgba(255, 0, 0, 0.2)';

  if (searchHighlightTimer) {
    clearTimeout(searchHighlightTimer);
  }

  searchHighlightTimer = setTimeout(() => {
    inputSearch.style.borderColor = '';
    inputSearch.style.boxShadow = '';
  }, 1000);
}

async function getAllMenuItems() {
  if (Array.isArray(allMenuCache)) {
    return allMenuCache;
  }

  const partners = await getData('./db/partners.json');
  const uniqueFiles = [...new Set(partners.map((p) => p.products).filter(Boolean))];

  const menus = await Promise.all(
    uniqueFiles.map(async (fileName) => {
      try {
        const items = await getData(`./db/${fileName}`);
        return Array.isArray(items) ? items : [];
      } catch (error) {
        console.error(error);
        return [];
      }
    })
  );

  allMenuCache = menus.flat();
  return allMenuCache;
}

async function searchMenuByName(query) {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  if (restaurantTitle) {
    restaurantTitle.textContent = `Результати пошуку: «${trimmedQuery}»`;
  }

  if (restaurantInfo) {
    restaurantInfo.innerHTML = '';
  }

  if (sectionRestaurants) sectionRestaurants.classList.add('hide');
  if (sectionMenu) sectionMenu.classList.remove('hide');

  if (cardsMenu) {
    cardsMenu.innerHTML = '<p>Пошук страв...</p>';
  }

  try {
    const allItems = await getAllMenuItems();
    const matches = allItems.filter((item) =>
      String(item.name || '').toLowerCase().includes(normalizedQuery)
    );

    if (matches.length === 0) {
      if (cardsMenu) {
        cardsMenu.innerHTML = '<p>За вашим запитом страв не знайдено.</p>';
      }
      return;
    }

    renderMenu(matches);
  } catch (error) {
    console.error(error);
    if (cardsMenu) {
      cardsMenu.innerHTML = '<p>Не вдалося виконати пошук.</p>';
    }
  }
}

function toggleModalAuth() {
  modalAuth.classList.toggle('is-open');
  loginInput.style.borderColor = '';
  passwordInput.style.borderColor = '';

  if (modalAuth.classList.contains('is-open')) {
    document.body.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = '';
  }
}

function hideCheckoutForm() {
  checkoutBlock.classList.add('hide');
  if (buttonOrderCart) buttonOrderCart.disabled = false;
  checkoutPhone.style.borderColor = '';
  checkoutAddress.style.borderColor = '';
}

function toggleModalCart() {
  if (!modalCart) return;
  modalCart.classList.toggle('is-open');

  if (modalCart.classList.contains('is-open')) {
    hideCheckoutForm();
    renderCart();
    document.body.style.overflow = 'hidden';
  } else {
    hideCheckoutForm();
    document.body.style.overflow = '';
  }
}

function logIn(event) {
  event.preventDefault();
  login = loginInput.value.trim();
  const password = passwordInput.value.trim();

  if (!login || !password) {
    if (!login) {
      loginInput.style.borderColor = 'red';
    }
    if (!password) {
      passwordInput.style.borderColor = 'red';
    }
    alert('Заповніть логін та пароль!');
    return;
  }

  loginInput.style.borderColor = '';
  passwordInput.style.borderColor = '';
  localStorage.setItem('login', login);
  loadCart();
  toggleModalAuth();
  buttonAuth.removeEventListener('click', toggleModalAuth);
  closeAuth.removeEventListener('click', toggleModalAuth);
  logInForm.removeEventListener('submit', logIn);
  logInForm.reset();
  checkAuth();
}

function logOut() {
  login = '';
  localStorage.removeItem('login');
  cart = [];
  updateCartButtonBadge(false);
  buttonAuth.style.display = '';
  buttonOut.style.display = '';
  userName.style.display = '';
  userName.textContent = '';
  if (cartButton) cartButton.style.display = '';
  ordersButton.style.display = 'none';
  ordersButton.textContent = 'Мої замовлення';
  modalOrders.classList.remove('is-open');
  buttonOut.removeEventListener('click', logOut);
  showRestaurants();
  checkAuth();
}

function authorized() {
  const adminMode = isAdmin();
  userName.textContent = adminMode ? `${login} (admin)` : login;
  buttonAuth.style.display = 'none';
  buttonOut.style.display = 'flex';
  userName.style.display = 'inline';
  if (cartButton) cartButton.style.display = 'flex';
  ordersButton.style.display = 'flex';
  ordersButton.textContent = adminMode ? 'Продажі та замовлення' : 'Мої замовлення';
  updateCartButtonBadge(false);
  buttonOut.addEventListener('click', logOut);
}

function notAuthorized() {
  buttonAuth.addEventListener('click', toggleModalAuth);
  closeAuth.addEventListener('click', toggleModalAuth);
  logInForm.addEventListener('submit', logIn);
}

function checkAuth() {
  if (login) {
    authorized();
  } else {
    notAuthorized();
  }
}

function renderCart() {
  if (!modalBodyCart || !modalPricetag) return;

  modalBodyCart.textContent = '';

  if (cart.length === 0) {
    modalBodyCart.innerHTML = '<p>Кошик порожній</p>';
    modalPricetag.textContent = '0 ₴';
    hideCheckoutForm();
    return;
  }

  let totalPrice = 0;

  cart.forEach((item) => {
    totalPrice += item.price * item.count;

    const row = document.createElement('div');
    row.className = 'food-row';
    row.dataset.id = item.id;

    row.innerHTML = `
      <span class="food-name">${escapeHTML(item.name)}</span>
      <strong class="food-price">${item.price * item.count} ₴</strong>
      <div class="food-counter">
        <button class="counter-button counter-minus" data-id="${escapeHTML(item.id)}">-</button>
        <span class="counter">${item.count}</span>
        <button class="counter-button counter-plus" data-id="${escapeHTML(item.id)}">+</button>
      </div>
    `;

    modalBodyCart.append(row);
  });

  modalPricetag.textContent = `${totalPrice} ₴`;
}

function addToCart(product, triggerButton) {
  if (!login) {
    toggleModalAuth();
    return;
  }

  const existingItem = cart.find((item) => item.id === product.id);
  if (existingItem) {
    existingItem.count += 1;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: Number(product.price),
      count: 1,
    });
  }

  saveCart();
  renderCart();
  updateCartButtonBadge(true);
  animateAddButton(triggerButton);
  showCartToast(product.name);
}

function changeCount(id, delta) {
  const index = cart.findIndex((item) => item.id === id);
  if (index === -1) return;

  cart[index].count += delta;
  if (cart[index].count <= 0) {
    cart.splice(index, 1);
  }

  saveCart();
  renderCart();
  updateCartButtonBadge(false);
}

function clearCart() {
  cart = [];
  saveCart();
  renderCart();
  updateCartButtonBadge(false);
}

function openCheckoutForm() {
  if (cart.length === 0) {
    alert('Кошик порожній!');
    return;
  }

  if (addressHeaderInput && addressHeaderInput.value.trim() && !checkoutAddress.value.trim()) {
    checkoutAddress.value = addressHeaderInput.value.trim();
  }

  checkoutBlock.classList.remove('hide');
  if (buttonOrderCart) buttonOrderCart.disabled = true;
  checkoutPhone.focus();
}

async function submitOrder(event) {
  event.preventDefault();

  const rawPhone = checkoutPhone.value.trim();
  const phone = normalizePhone(rawPhone);
  const address = checkoutAddress.value.trim();
  const comment = checkoutComment.value.trim();

  checkoutPhone.style.borderColor = '';
  checkoutAddress.style.borderColor = '';

  if (!phone || !address) {
    if (!phone) checkoutPhone.style.borderColor = 'red';
    if (!address) checkoutAddress.style.borderColor = 'red';
    alert('Вкажіть коректний номер телефону (наприклад, +380XXXXXXXXX) та адресу доставки!');
    return;
  }

  const totalPrice = cart.reduce((sum, item) => sum + item.price * item.count, 0);

  const orderRecord = {
    login: login || 'guest',
    phone,
    address,
    comment,
    items: cart.map((item) => ({ ...item })),
    totalPrice,
    status: 'new',
    createdAt: new Date().toISOString(),
  };

  try {
    const orderId = await saveOrderToDB(orderRecord);
    alert(
      `Замовлення №${orderId} збережено в базі!\nКлієнт: ${login}\nТелефон: ${phone}\nАдреса: ${address}${comment ? `\nКоментар: ${comment}` : ''}\nСума: ${totalPrice} ₴`
    );
    checkoutBlock.reset();
    clearCart();
    toggleModalCart();
  } catch (error) {
    console.error('Помилка збереження замовлення:', error);
    alert('Не вдалося зберегти замовлення в базі даних.');
  }
}

function renderRestaurantCard(partner) {
  const card = document.createElement('a');
  card.className = 'card card-restaurant';
  card.href = '#';
  card.dataset.products = partner.products;
  card.dataset.name = partner.name;
  card.dataset.time = partner.time_of_delivery;
  card.dataset.stars = partner.stars;
  card.dataset.price = partner.price;
  card.dataset.kitchen = partner.kitchen;

  card.innerHTML = `
    <img src="${escapeHTML(partner.image)}" alt="${escapeHTML(partner.name)}" class="card-image" />
    <div class="card-text">
      <div class="card-heading">
        <h3 class="card-title">${escapeHTML(partner.name)}</h3>
        <span class="card-tag tag">${escapeHTML(partner.time_of_delivery)} хв</span>
      </div>
      <div class="card-info">
        <div class="rating">${escapeHTML(partner.stars)}</div>
        <div class="price">Від ${escapeHTML(partner.price)} ₴</div>
        <div class="category">${escapeHTML(partner.kitchen)}</div>
      </div>
    </div>
  `;

  return card;
}

function renderRestaurants(data) {
  if (!cardsRestaurants) return;
  cardsRestaurants.textContent = '';
  data.forEach((partner) => {
    cardsRestaurants.append(renderRestaurantCard(partner));
  });
}

function renderRestaurantInfo(partnerData) {
  if (restaurantTitle) {
    restaurantTitle.textContent = partnerData.name;
  }

  if (restaurantInfo) {
    restaurantInfo.innerHTML = `
      <div class="rating">${escapeHTML(partnerData.stars)}</div>
      <div class="price">Від ${escapeHTML(partnerData.price)} ₴</div>
      <div class="category">${escapeHTML(partnerData.kitchen)}</div>
      <div class="delivery-time">${escapeHTML(partnerData.time_of_delivery)} хв</div>
    `;
  }
}

function renderMenuCard(item) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = item.id;
  card.dataset.name = item.name;
  card.dataset.price = item.price;

  card.innerHTML = `
    <img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}" class="card-image" />
    <div class="card-text">
      <div class="card-heading">
        <h3 class="card-title card-title-reg">${escapeHTML(item.name)}</h3>
      </div>
      <div class="card-info">
        <div class="ingredients">${escapeHTML(item.description)}</div>
      </div>
      <div class="card-buttons">
        <button class="button button-primary button-add-cart" style="transition: background-color 0.2s ease, border-color 0.2s ease, transform 0.12s ease;">
          <span class="button-cart-text">У кошик</span>
          <span class="button-cart-svg"></span>
        </button>
        <strong class="card-price-bold">${escapeHTML(item.price)} ₴</strong>
      </div>
    </div>
  `;

  return card;
}

function renderMenu(items) {
  if (!cardsMenu) return;
  cardsMenu.textContent = '';
  items.forEach((item) => {
    cardsMenu.append(renderMenuCard(item));
  });
}

async function openRestaurant(card) {
  const partnerData = {
    name: card.dataset.name,
    time_of_delivery: card.dataset.time,
    stars: card.dataset.stars,
    price: card.dataset.price,
    kitchen: card.dataset.kitchen,
    products: card.dataset.products,
  };

  renderRestaurantInfo(partnerData);

  if (sectionRestaurants) sectionRestaurants.classList.add('hide');
  if (sectionMenu) sectionMenu.classList.remove('hide');

  try {
    const menuItems = await getData(`./db/${partnerData.products}`);
    renderMenu(menuItems);
  } catch (error) {
    console.error(error);
    if (cardsMenu) {
      cardsMenu.innerHTML = '<p>Не вдалося завантажити меню.</p>';
    }
  }
}

ordersButton.addEventListener('click', toggleModalOrders);

modalOrders.addEventListener('click', async function (event) {
  if (
    event.target === modalOrders ||
    event.target.closest('.close-orders') ||
    event.target.closest('.close-orders-btn')
  ) {
    toggleModalOrders();
    return;
  }

  const deleteBtn = event.target.closest('.delete-order-btn');
  if (deleteBtn && isAdmin()) {
    const orderId = Number(deleteBtn.dataset.id);
    if (!Number.isFinite(orderId)) return;
    try {
      await deleteOrderFromDB(orderId);
      await renderOrdersModal();
    } catch (error) {
      console.error(error);
      alert('Не вдалося видалити замовлення.');
    }
  }
});

modalOrders.addEventListener('change', async function (event) {
  const select = event.target.closest('.order-status-select');
  if (!select || !isAdmin()) return;

  const orderId = Number(select.dataset.id);
  if (!Number.isFinite(orderId)) return;

  try {
    await updateOrderStatusInDB(orderId, select.value);
    await renderOrdersModal();
  } catch (error) {
    console.error(error);
    alert('Не вдалося оновити статус замовлення.');
  }
});

if (clearAllOrdersButton) {
  clearAllOrdersButton.addEventListener('click', async function () {
    if (!isAdmin()) return;
    if (!confirm('Видалити всі замовлення з бази DeliveryFoodDB?')) return;

    try {
      await clearOrdersInDB();
      await renderOrdersModal();
    } catch (error) {
      console.error(error);
      alert('Не вдалося очистити базу замовлень.');
    }
  });
}

if (inputSearch) {
  inputSearch.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();

    const value = inputSearch.value.trim();
    if (!value) {
      highlightInvalidSearch();
      return;
    }

    inputSearch.style.borderColor = '';
    inputSearch.style.boxShadow = '';
    searchMenuByName(value);
  });

  inputSearch.addEventListener('input', function () {
    if (inputSearch.value.trim()) {
      inputSearch.style.borderColor = '';
      inputSearch.style.boxShadow = '';
    }
  });
}

if (cardsRestaurants) {
  cardsRestaurants.addEventListener('click', function (event) {
    const card = event.target.closest('.card');
    if (!card) return;

    event.preventDefault();

    if (!login) {
      toggleModalAuth();
      return;
    }

    openRestaurant(card);
  });
}

if (cardsMenu) {
  cardsMenu.addEventListener('click', function (event) {
    const addButton = event.target.closest('.button-add-cart');
    if (!addButton) return;

    const card = addButton.closest('.card');
    if (!card) return;

    addToCart(
      {
        id: card.dataset.id,
        name: card.dataset.name,
        price: card.dataset.price,
      },
      addButton
    );
  });
}

if (cartButton) {
  cartButton.addEventListener('click', toggleModalCart);
}

if (closeCart) {
  closeCart.addEventListener('click', toggleModalCart);
}

if (modalCart) {
  modalCart.addEventListener('click', function (event) {
    if (event.target === modalCart) {
      toggleModalCart();
      return;
    }

    const minusBtn = event.target.closest('.counter-minus');
    if (minusBtn) {
      changeCount(minusBtn.dataset.id, -1);
      return;
    }

    const plusBtn = event.target.closest('.counter-plus');
    if (plusBtn) {
      changeCount(plusBtn.dataset.id, 1);
    }
  });
}

if (buttonClearCart) {
  buttonClearCart.addEventListener('click', clearCart);
}

if (buttonOrderCart) {
  buttonOrderCart.addEventListener('click', openCheckoutForm);
}

if (checkoutCancel) {
  checkoutCancel.addEventListener('click', hideCheckoutForm);
}

checkoutBlock.addEventListener('submit', submitOrder);

if (checkoutPhone) {
  checkoutPhone.addEventListener('input', function () {
    if (checkoutPhone.value.trim()) checkoutPhone.style.borderColor = '';
  });
}

if (checkoutAddress) {
  checkoutAddress.addEventListener('input', function () {
    if (checkoutAddress.value.trim()) checkoutAddress.style.borderColor = '';
  });
}

if (buttonBack) {
  buttonBack.addEventListener('click', showRestaurants);
}

if (logo) {
  logo.addEventListener('click', showRestaurants);
}

if (modalAuth) {
  modalAuth.addEventListener('click', function (event) {
    if (event.target === modalAuth) {
      toggleModalAuth();
    }
  });
}

if (loginInput) {
  loginInput.addEventListener('input', function () {
    if (loginInput.value.trim()) {
      loginInput.style.borderColor = '';
    }
  });
}

if (passwordInput) {
  passwordInput.addEventListener('input', function () {
    if (passwordInput.value.trim()) {
      passwordInput.style.borderColor = '';
    }
  });
}

async function init() {
  loadCart();
  checkAuth();

  try {
    await openOrdersDB();
    const partners = await getData('./db/partners.json');
    renderRestaurants(partners);
  } catch (error) {
    console.error(error);
  }
}

init();
