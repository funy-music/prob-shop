// ==========================================
// 1. CẤU HÌNH SUPABASE & DISCORD
// ==========================================
const CONFIG = {
  SUPABASE_URL: "https://hnvlqpwiahzfagfafbfb.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhudmxxcHdpYWh6ZmFnZmFmYmZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNjU5NjIsImV4cCI6MjExMjc0MTk2Mn0.FusFmij2flP0tyhSIh7_b35_RD-lv5HtT00LQlUrXuI",
  STORAGE_BUCKET: "product-images",
  DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1581851217070661784/OSYKDY8ap07CVw-Vn1IH0lbSzjcBYrJ8xPDg9YFvvEeH0oqQIZ2upa8lGmnqrkmJjlLM"
};

const supabaseClient = window.supabase.createClient(
  CONFIG.SUPABASE_URL,
  CONFIG.SUPABASE_ANON_KEY
);

// ==========================================
// 2. QUẢN LÝ TRẠNG THÁI (STATE)
// ==========================================
let products = [];
let cart = JSON.parse(localStorage.getItem("binh_an_shop_cart")) || [];
let giftCodes = [];
let appliedVoucher = null; // { code, discount_percent }
let currentEditingProduct = null;
let toastTimer = null;
let saleEvent = {
  id: 1,
  title: "Binh An Shop Sale",
  discount_percent: 0,
  is_active: false
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const formatPrice = (amount) => {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  if (num <= 0) return "Free";
  return num.toLocaleString("vi-VN") + "đ";
};

const getActiveSalePercent = () => {
  if (!saleEvent.is_active) return 0;
  return Math.min(100, Math.max(0, Number(saleEvent.discount_percent) || 0));
};

const getEffectiveDiscountPercent = () => {
  const eventPct = getActiveSalePercent();
  const voucherPct = appliedVoucher
    ? Math.min(100, Math.max(0, Number(appliedVoucher.discount_percent) || 0))
    : 0;
  return Math.max(eventPct, voucherPct);
};

const getFinalPrice = (price, discountPercent = getEffectiveDiscountPercent()) => {
  const base = Math.max(0, Number(price) || 0);
  const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  if (pct >= 100) return 0;
  if (pct <= 0) return base;
  return Math.max(0, Math.round(base * (1 - pct / 100)));
};

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ==========================================
// 3. GIAO DIỆN TỐI / SÁNG (DARK MODE)
// ==========================================
function applyTheme(isDark) {
  document.body.classList.toggle("dark", isDark);
  localStorage.setItem("binh_an_shop_dark_mode", isDark ? "1" : "0");

  const themeBtn = document.getElementById("btn-toggle-theme");
  if (themeBtn) {
    themeBtn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";
  }
}

function initTheme() {
  const saved = localStorage.getItem("binh_an_shop_dark_mode");
  if (saved === "1" || saved === "0") {
    applyTheme(saved === "1");
    return;
  }
  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark);
}

// ==========================================
// 4. EVENT SALE TOÀN SHOP
// ==========================================
async function fetchSaleEvent() {
  const { data, error } = await supabaseClient
    .from("sale_events")
    .select("*")
    .eq("id", 1)
    .single();

  if (!error && data) {
    saleEvent = data;
  }
  renderSaleEventUI();
}

function renderSaleEventUI() {
  const statusEl = document.getElementById("sale-event-status");
  const titleInput = document.getElementById("event-title");
  const percentInput = document.getElementById("event-percent");
  const toggleBtn = document.getElementById("btn-toggle-sale-event");

  if (titleInput && document.activeElement !== titleInput) {
    titleInput.value = saleEvent.title || "";
  }
  if (percentInput && document.activeElement !== percentInput) {
    percentInput.value = Number(saleEvent.discount_percent) > 0 ? saleEvent.discount_percent : "";
  }

  const activePct = getActiveSalePercent();

  if (statusEl && toggleBtn) {
    if (activePct > 0) {
      statusEl.textContent = `Đang bật (-${activePct}%)`;
      statusEl.className = "sale-badge on";
      toggleBtn.textContent = "Tắt Event Sale";
      toggleBtn.className = "btn btn-outline";
    } else {
      statusEl.textContent = "Đang tắt";
      statusEl.className = "sale-badge off";
      toggleBtn.textContent = "Bật Event Sale";
      toggleBtn.className = "btn btn-primary";
    }
  }

  const mainEl = document.querySelector("main.container");
  if (mainEl) {
    let banner = document.getElementById("sale-event-banner");
    if (activePct > 0) {
      if (!banner) {
        banner = document.createElement("div");
        banner.id = "sale-event-banner";
        banner.className = "sale-banner";
        mainEl.prepend(banner);
      }
      banner.innerHTML = `
        <span>🔥 <strong>${escapeHtml(saleEvent.title || "Event Sale")}</strong>: Giảm ngay <strong>${activePct}%</strong> toàn bộ sản phẩm!</span>
      `;
    } else if (banner) {
      banner.remove();
    }
  }
}

async function toggleSaleEvent() {
  const titleInput = document.getElementById("event-title");
  const percentInput = document.getElementById("event-percent");
  const nextActive = !saleEvent.is_active;

  const title = (titleInput?.value || "").trim() || "Binh An Shop Sale";
  const pct = Math.min(100, Math.max(0, Number(percentInput?.value) || 0));

  if (nextActive && pct <= 0) {
    showToast("Nhập số % giảm giá (1 - 100) trước khi bật event!");
    return;
  }

  const nextState = {
    id: 1,
    title,
    discount_percent: nextActive ? pct : 0,
    is_active: nextActive,
    updated_at: new Date().toISOString()
  };

  const { error } = await supabaseClient
    .from("sale_events")
    .upsert(nextState, { onConflict: "id" });

  if (error) {
    console.error("Lỗi lưu Event Sale:", error);
    showToast("Không lưu được Event Sale! Kiểm tra bảng sale_events trên Supabase.");
    return;
  }

  saleEvent = nextState;
  renderSaleEventUI();
  refreshPricingViews();
  showToast(
    nextActive
      ? `Đã bật "${title}" giảm ${pct}% cho toàn bộ sản phẩm!`
      : "Đã tắt Event Sale, sản phẩm trở về giá gốc!"
  );
}

// ==========================================
// 5. MÃ ĐỔI QUÀ VIP (GIFT CODES)
// ==========================================
async function fetchGiftCodes() {
  const { data, error } = await supabaseClient
    .from("gift_codes")
    .select("*")
    .order("created_at", { ascending: false });

  if (!error && data) {
    giftCodes = data;
    if (appliedVoucher) {
      const matched = giftCodes.find(
        (g) => g.code.toUpperCase() === appliedVoucher.code.toUpperCase() && g.is_active
      );
      if (matched) {
        appliedVoucher = { code: matched.code, discount_percent: matched.discount_percent };
      } else {
        appliedVoucher = null;
      }
    }
  }
  renderGiftCodesAdmin();
  renderVoucherUI();
}

function renderGiftCodesAdmin() {
  const listEl = document.getElementById("gift-code-list");
  if (!listEl) return;

  if (giftCodes.length === 0) {
    listEl.innerHTML = `<span style="font-size:0.84rem; color:var(--muted);">Chưa có mã đổi quà nào.</span>`;
    return;
  }

  listEl.innerHTML = giftCodes
    .map(
      (g) => `
      <div class="gift-code-chip ${g.is_active ? "" : "disabled"}">
        <strong>${escapeHtml(g.code)}</strong>
        <span>-${Number(g.discount_percent) || 0}%</span>
        <button type="button" class="btn btn-sm btn-edit" onclick="toggleGiftCode(${Number(g.id)}, ${!g.is_active})">
          ${g.is_active ? "Tắt" : "Bật"}
        </button>
        <button type="button" class="btn btn-sm btn-delete" onclick="deleteGiftCode(${Number(g.id)})">✕</button>
      </div>
    `
    )
    .join("");
}

window.toggleGiftCode = async function (id, nextActive) {
  const { error } = await supabaseClient
    .from("gift_codes")
    .update({ is_active: nextActive })
    .eq("id", id);

  if (error) {
    showToast("Lỗi đổi trạng thái mã quà!");
    return;
  }

  await fetchGiftCodes();
  refreshPricingViews();
};

window.deleteGiftCode = async function (id) {
  const { error } = await supabaseClient.from("gift_codes").delete().eq("id", id);
  if (error) {
    showToast("Lỗi xóa mã quà!");
    return;
  }
  showToast("Đã xóa mã đổi quà!");
  await fetchGiftCodes();
  refreshPricingViews();
};

function renderVoucherUI() {
  const msgEl = document.getElementById("voucher-message");
  const clearBtn = document.getElementById("btn-clear-voucher");
  const inputEl = document.getElementById("voucher-input");
  if (!msgEl || !clearBtn || !inputEl) return;

  if (appliedVoucher) {
    inputEl.value = appliedVoucher.code;
    msgEl.textContent = `🎟️ Đã áp dụng phiếu VIP "${appliedVoucher.code}" (-${appliedVoucher.discount_percent}%)`;
    msgEl.className = "voucher-message valid";
    clearBtn.classList.remove("hidden");
  } else {
    msgEl.textContent = "";
    msgEl.className = "voucher-message";
    clearBtn.classList.add("hidden");
  }
}

async function applyVoucherCode() {
  const inputEl = document.getElementById("voucher-input");
  const msgEl = document.getElementById("voucher-message");
  const rawCode = (inputEl?.value || "").trim().toUpperCase();

  if (!rawCode) {
    msgEl.textContent = "Vui lòng nhập mã đổi quà chữ & số.";
    msgEl.className = "voucher-message invalid";
    return;
  }

  const { data, error } = await supabaseClient
    .from("gift_codes")
    .select("*")
    .ilike("code", rawCode)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) {
    appliedVoucher = null;
    renderVoucherUI();
    msgEl.textContent = "Mã đổi quà không tồn tại hoặc đã hết hiệu lực.";
    msgEl.className = "voucher-message invalid";
    refreshPricingViews();
    return;
  }

  appliedVoucher = { code: data.code, discount_percent: data.discount_percent };
  renderVoucherUI();
  refreshPricingViews();
  showToast(`Áp dụng mã VIP ${data.code} (-${data.discount_percent}%) thành công!`);
}

// ==========================================
// 6. LẤY & HIỂN THỊ SẢN PHẨM TỪ SUPABASE
// ==========================================
async function fetchProducts() {
  const grid = document.getElementById("product-grid");
  const { data, error } = await supabaseClient
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Lỗi tải sản phẩm:", error);
    grid.innerHTML = `<p style="color: #ef4444;">Không kết nối được Supabase. Kiểm tra lại URL/Key nhé!</p>`;
    return;
  }

  products = data || [];
  cart = cart.filter((item) => {
    const prod = products.find((p) => p.id === item.id);
    return prod && !prod.out_of_stock;
  });
  saveCart();
  refreshPricingViews();
}

function refreshPricingViews() {
  const keyword = (document.getElementById("search-input")?.value || "").toLowerCase().trim();
  const filtered = keyword
    ? products.filter(
        (p) =>
          p.title.toLowerCase().includes(keyword) ||
          (p.description && p.description.toLowerCase().includes(keyword))
      )
    : products;

  renderProducts(filtered);
  renderAdminProducts();
  updateCartUI();
}

function renderProducts(list) {
  const grid = document.getElementById("product-grid");
  if (list.length === 0) {
    grid.innerHTML = `<p style="color: var(--muted);">Chưa có sản phẩm nào trên kệ.</p>`;
    return;
  }

  const discountPct = getEffectiveDiscountPercent();

  grid.innerHTML = list
    .map((p) => {
      const isSoldOut = Boolean(p.out_of_stock);
      const finalPrice = getFinalPrice(p.price, discountPct);
      const hasDiscount = !isSoldOut && (discountPct > 0 || finalPrice !== Number(p.price));
      const safeTitle = escapeHtml(p.title);
      const safeDesc = escapeHtml(p.description || "");
      const safeImg = escapeHtml(p.image_url || "https://placehold.co/400x300?text=Binh+An+Shop");

      return `
        <article class="product-card ${isSoldOut ? "is-sold-out" : ""}">
          <img src="${safeImg}" alt="${safeTitle}" class="product-img" onerror="this.src='https://placehold.co/400x300?text=No+Image'" />
          <div class="product-body">
            <h3 class="product-title">${safeTitle}</h3>
            <p class="product-desc">${safeDesc}</p>
            <div class="product-footer">
              <div class="price-box">
                ${
                  hasDiscount
                    ? `<span class="price-original">${formatPrice(p.price)}</span>
                       <span class="price-sale">${formatPrice(finalPrice)}</span>`
                    : `<span class="product-price">${formatPrice(finalPrice)}</span>`
                }
              </div>
              ${
                isSoldOut
                  ? `<span class="sold-out-label">Đã hết hàng</span>`
                  : `<button type="button" class="btn btn-primary" onclick="addToCart(${Number(p.id)})">+ Thêm</button>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

// ==========================================
// 7. ADMIN PANEL: UPLOAD ẢNH, THÊM, SỬA, XÓA
// ==========================================
function renderAdminProducts() {
  const listEl = document.getElementById("admin-product-list");
  document.getElementById("admin-prod-count").textContent = products.length;

  if (products.length === 0) {
    listEl.innerHTML = `<p style="color: var(--muted); font-size:0.9rem;">Chưa có sản phẩm nào.</p>`;
    return;
  }

  const discountPct = getEffectiveDiscountPercent();

  listEl.innerHTML = products
    .map((p) => {
      const isSoldOut = Boolean(p.out_of_stock);
      const finalPrice = getFinalPrice(p.price, discountPct);
      const hasDiscount = !isSoldOut && discountPct > 0;
      const safeTitle = escapeHtml(p.title);
      const safeImg = escapeHtml(p.image_url || "https://placehold.co/100x100?text=No+Img");

      return `
        <div class="admin-item">
          <img src="${safeImg}" alt="${safeTitle}" />
          <div class="admin-item-info">
            <h4>${safeTitle}</h4>
            <span>
              ${
                hasDiscount
                  ? `${formatPrice(finalPrice)} <span class="admin-sale-tag">-${discountPct}%</span>`
                  : formatPrice(finalPrice)
              }
              ${isSoldOut ? `<span class="admin-stock-tag">Đã hết hàng</span>` : ""}
            </span>
          </div>
          <div class="admin-item-actions">
            <button type="button" class="btn btn-sm btn-edit" onclick="startEditProduct(${Number(p.id)})">Sửa</button>
            <button type="button" class="btn btn-sm btn-delete" onclick="deleteProduct(${Number(p.id)})">Xóa</button>
          </div>
        </div>
      `;
    })
    .join("");
}

async function uploadImageToSupabase(file) {
  const rawExt = file.name.includes(".") ? file.name.split(".").pop() : "jpg";
  const fileExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;

  const { error: uploadError } = await supabaseClient.storage
    .from(CONFIG.STORAGE_BUCKET)
    .upload(fileName, file);

  if (uploadError) throw uploadError;

  const { data } = supabaseClient.storage
    .from(CONFIG.STORAGE_BUCKET)
    .getPublicUrl(fileName);

  return data.publicUrl;
}

window.startEditProduct = function (id) {
  const prod = products.find((p) => p.id === id);
  if (!prod) return;

  currentEditingProduct = prod;
  document.getElementById("form-mode-title").textContent = `✏️ Sửa: ${prod.title}`;
  document.getElementById("edit-prod-id").value = prod.id;
  document.getElementById("prod-title").value = prod.title;
  document.getElementById("prod-desc").value = prod.description || "";
  document.getElementById("prod-price").value = prod.price;
  document.getElementById("prod-out-of-stock").checked = Boolean(prod.out_of_stock);
  document.getElementById("prod-file").value = "";

  const preview = document.getElementById("img-preview");
  if (prod.image_url) {
    preview.src = prod.image_url;
    preview.classList.remove("hidden");
  } else {
    preview.classList.add("hidden");
  }

  document.getElementById("btn-save-product").textContent = "Cập nhật sản phẩm";
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
};

function resetAdminForm() {
  currentEditingProduct = null;
  document.getElementById("product-form").reset();
  document.getElementById("edit-prod-id").value = "";
  document.getElementById("prod-out-of-stock").checked = false;
  document.getElementById("form-mode-title").textContent = "➕ Thêm sản phẩm mới";
  document.getElementById("btn-save-product").textContent = "Lưu sản phẩm";
  document.getElementById("btn-cancel-edit").classList.add("hidden");
  document.getElementById("img-preview").classList.add("hidden");
}

window.deleteProduct = async function (id) {
  if (!confirm("Xóa sản phẩm này khỏi shop?")) return;

  const { error } = await supabaseClient.from("products").delete().eq("id", id);
  if (error) {
    showToast("Lỗi khi xóa sản phẩm!");
    console.error(error);
    return;
  }

  if (currentEditingProduct && currentEditingProduct.id === id) {
    resetAdminForm();
  }
  showToast("Đã xóa sản phẩm!");
  await fetchProducts();
};

// ==========================================
// 8. LOGIC GIỎ HÀNG
// ==========================================
function saveCart() {
  localStorage.setItem("binh_an_shop_cart", JSON.stringify(cart));
  updateCartUI();
}

window.addToCart = function (productId) {
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  if (product.out_of_stock) {
    showToast("Sản phẩm này đã hết hàng!");
    return;
  }

  const existing = cart.find((item) => item.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      id: product.id,
      title: product.title,
      basePrice: Number(product.price) || 0,
      qty: 1
    });
  }

  saveCart();
  showToast(`Đã thêm "${product.title}" vào giỏ!`);
};

window.changeQty = function (productId, delta) {
  const index = cart.findIndex((item) => item.id === productId);
  if (index === -1) return;

  cart[index].qty += delta;
  if (cart[index].qty <= 0) {
    cart.splice(index, 1);
  }
  saveCart();
};

function getCartComputedItems() {
  const discountPct = getEffectiveDiscountPercent();
  return cart.map((item) => {
    const prod = products.find((p) => p.id === item.id);
    const basePrice = prod ? Number(prod.price) || 0 : Number(item.basePrice ?? item.price) || 0;
    const unitPrice = getFinalPrice(basePrice, discountPct);
    return {
      ...item,
      unitPrice,
      subTotal: unitPrice * item.qty
    };
  });
}

function updateCartUI() {
  const totalCount = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById("cart-count").textContent = totalCount;

  const cartItemsEl = document.getElementById("cart-items");
  const cartTotalEl = document.getElementById("cart-total");

  if (cart.length === 0) {
    cartItemsEl.innerHTML = `<p style="text-align:center; color: var(--muted); padding: 20px 0;">Giỏ hàng đang trống.</p>`;
    cartTotalEl.textContent = "Free";
    return;
  }

  const computedItems = getCartComputedItems();
  const totalMoney = computedItems.reduce((sum, item) => sum + item.subTotal, 0);

  cartItemsEl.innerHTML = computedItems
    .map(
      (item) => `
      <div class="cart-item">
        <div class="cart-item-info">
          <h4>${escapeHtml(item.title)}</h4>
          <span>${formatPrice(item.unitPrice)} x ${item.qty} = <strong>${formatPrice(item.subTotal)}</strong></span>
        </div>
        <div class="qty-controls">
          <button type="button" class="qty-btn" onclick="changeQty(${Number(item.id)}, -1)">-</button>
          <span>${item.qty}</span>
          <button type="button" class="qty-btn" onclick="changeQty(${Number(item.id)}, 1)">+</button>
        </div>
      </div>
    `
    )
    .join("");

  cartTotalEl.textContent = formatPrice(totalMoney);
}

// ==========================================
// 9. GỬI HÓA ĐƠN VỀ DISCORD WEBHOOK
// ==========================================
async function sendOrderToDiscord(orderData) {
  if (!CONFIG.DISCORD_WEBHOOK_URL || CONFIG.DISCORD_WEBHOOK_URL.includes("YOUR_WEBHOOK")) {
    console.warn("Chưa cấu hình DISCORD_WEBHOOK_URL trong CONFIG!");
    return;
  }

  const itemLines = orderData.items
    .map((i) => `• **${i.title}** x${i.qty} — ${formatPrice(i.subTotal)}`)
    .join("\n");

  const fields = [
    { name: "👤 Người đặt", value: `**${orderData.buyerName}**`, inline: true },
    { name: "💰 Tổng tiền", value: `**${formatPrice(orderData.total)}**`, inline: true }
  ];

  if (orderData.voucherCode) {
    fields.push({ name: "🎟️ Mã VIP", value: `**${orderData.voucherCode}**`, inline: true });
  }

  fields.push(
    { name: "🛒 Danh sách sản phẩm", value: itemLines },
    { name: "📝 Ghi chú", value: orderData.note || "Không có" }
  );

  const payload = {
    username: "Binh An Shop",
    embeds: [
      {
        title: "Bạn có đơn hàng mới Từ Binh An Shop",
        color: 2450411,
        fields,
        timestamp: new Date().toISOString()
      }
    ]
  };

  const res = await fetch(CONFIG.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`Discord Webhook lỗi: ${res.status}`);
  }
}

// ==========================================
// 10. SỰ KIỆN DOM & HOTKEY CTRL + SHIFT + U
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  await fetchSaleEvent();
  await fetchGiftCodes();
  await fetchProducts();
  updateCartUI();

  const themeBtn = document.getElementById("btn-toggle-theme");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      applyTheme(!document.body.classList.contains("dark"));
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "u") {
      e.preventDefault();
      document.getElementById("admin-modal").classList.toggle("hidden");
    }
  });

  document.addEventListener("click", (e) => {
    const closeTrigger = e.target.closest("[data-close]");
    if (closeTrigger) {
      const modalId = closeTrigger.getAttribute("data-close");
      const targetModal = document.getElementById(modalId);
      if (targetModal) targetModal.classList.add("hidden");
      return;
    }

    if (e.target.classList && e.target.classList.contains("modal")) {
      e.target.classList.add("hidden");
    }
  });

  const toggleSaleBtn = document.getElementById("btn-toggle-sale-event");
  if (toggleSaleBtn) {
    toggleSaleBtn.addEventListener("click", toggleSaleEvent);
  }

  document.getElementById("gift-code-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const codeInput = document.getElementById("gift-code-text");
    const pctInput = document.getElementById("gift-code-percent");
    const addBtn = document.getElementById("btn-add-gift-code");

    const code = codeInput.value.trim().toUpperCase();
    const discountPercent = Math.min(100, Math.max(1, Number(pctInput.value) || 0));

    if (!code || discountPercent < 1) {
      showToast("Nhập mã chữ & số và % giảm (1 - 100)!");
      return;
    }

    addBtn.disabled = true;
    try {
      const { error } = await supabaseClient
        .from("gift_codes")
        .upsert(
          [{ code, discount_percent: discountPercent, is_active: true }],
          { onConflict: "code" }
        );
      if (error) throw error;

      codeInput.value = "";
      pctInput.value = "";
      showToast(`Đã lưu mã VIP ${code} (-${discountPercent}%)!`);
      await fetchGiftCodes();
    } catch (err) {
      console.error("Lỗi lưu mã VIP:", err);
      showToast("Không lưu được mã đổi quà! Kiểm tra bảng gift_codes.");
    } finally {
      addBtn.disabled = false;
    }
  });

  document.getElementById("btn-apply-voucher").addEventListener("click", applyVoucherCode);
  document.getElementById("voucher-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyVoucherCode();
    }
  });

  document.getElementById("btn-clear-voucher").addEventListener("click", () => {
    appliedVoucher = null;
    document.getElementById("voucher-input").value = "";
    renderVoucherUI();
    refreshPricingViews();
  });

  document.getElementById("prod-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    const preview = document.getElementById("img-preview");
    if (file) {
      preview.src = URL.createObjectURL(file);
      preview.classList.remove("hidden");
    }
  });

  document.getElementById("btn-cancel-edit").onclick = resetAdminForm;

  document.getElementById("product-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("btn-save-product");
    const fileInput = document.getElementById("prod-file");
    const file = fileInput.files[0];

    if (!currentEditingProduct && !file) {
      showToast("Vui lòng chọn ảnh cho sản phẩm!");
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Đang lưu...";

    try {
      let imageUrl = currentEditingProduct ? currentEditingProduct.image_url : "";
      if (file) {
        imageUrl = await uploadImageToSupabase(file);
      }

      const payload = {
        title: document.getElementById("prod-title").value.trim(),
        description: document.getElementById("prod-desc").value.trim(),
        price: Number(document.getElementById("prod-price").value),
        out_of_stock: document.getElementById("prod-out-of-stock").checked,
        image_url: imageUrl
      };

      if (currentEditingProduct) {
        const { error } = await supabaseClient
          .from("products")
          .update(payload)
          .eq("id", currentEditingProduct.id);
        if (error) throw error;
        showToast("Đã cập nhật sản phẩm!");
      } else {
        const { error } = await supabaseClient.from("products").insert([payload]);
        if (error) throw error;
        showToast("Đã đăng sản phẩm mới lên Binh An Shop!");
      }

      resetAdminForm();
      await fetchProducts();
    } catch (err) {
      console.error("Lỗi lưu sản phẩm:", err);
      showToast("Lỗi khi lưu lên Supabase! Kiểm tra cột out_of_stock & Storage Policy.");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = currentEditingProduct ? "Cập nhật sản phẩm" : "Lưu sản phẩm";
    }
  });

  document.getElementById("search-input").addEventListener("input", () => {
    refreshPricingViews();
  });

  document.getElementById("btn-open-cart").onclick = () =>
    document.getElementById("cart-modal").classList.remove("hidden");

  document.getElementById("checkout-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      showToast("Giỏ hàng đang trống, hãy chọn món trước nhé!");
      return;
    }

    const submitBtn = document.getElementById("btn-submit-order");
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang gửi hóa đơn...";

    const computedItems = getCartComputedItems();
    const total = computedItems.reduce((sum, item) => sum + item.subTotal, 0);
    const orderData = {
      buyerName: document.getElementById("buyer-name").value.trim(),
      note: document.getElementById("buyer-note").value.trim(),
      voucherCode: appliedVoucher ? `${appliedVoucher.code} (-${appliedVoucher.discount_percent}%)` : "",
      items: computedItems,
      total
    };

    try {
      await sendOrderToDiscord(orderData);

      cart = [];
      appliedVoucher = null;
      document.getElementById("voucher-input").value = "";
      renderVoucherUI();
      saveCart();
      e.target.reset();
      document.getElementById("cart-modal").classList.add("hidden");

      document.getElementById("success-message").innerHTML =
        `Hóa đơn của <strong>${escapeHtml(orderData.buyerName)}</strong> (<strong>${formatPrice(total)}</strong>) đã được ghi nhận. Khi nào bọn mình gặp nhau thì nhận nhé!`;
      document.getElementById("success-modal").classList.remove("hidden");
    } catch (err) {
      console.error("Lỗi gửi hóa đơn Discord:", err);
      showToast("Gửi hóa đơn về Discord bị lỗi! Kiểm tra lại Webhook URL.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "🚀 Chốt Đơn & Gửi Hóa Đơn";
    }
  });
});
