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
let cart = JSON.parse(localStorage.getItem("prob_shop_cart")) || [];
let currentEditingProduct = null;
let saleEvent = {
  id: 1,
  title: "Prob Shop Sale",
  discount_percent: 0,
  is_active: false
};

const formatVND = (amount) => Number(amount).toLocaleString("vi-VN") + "đ";

const getActiveSalePercent = () => {
  if (!saleEvent.is_active) return 0;
  return Math.min(99, Math.max(0, Number(saleEvent.discount_percent) || 0));
};

const getFinalPrice = (price, salePercent) => {
  const pct = Math.min(99, Math.max(0, Number(salePercent) || 0));
  if (pct <= 0) return Number(price);
  return Math.round(Number(price) * (1 - pct / 100));
};

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3000);
}

// ==========================================
// 3. GIAO DIỆN TỐI / SÁNG (DARK MODE)
// ==========================================
function applyTheme(isDark) {
  document.body.classList.toggle("dark", isDark);
  localStorage.setItem("prob_shop_dark_mode", isDark ? "1" : "0");

  const themeBtn = document.getElementById("btn-toggle-theme");
  if (themeBtn) {
    themeBtn.textContent = isDark ? "☀️ Sáng" : "🌙 Tối";
  }
}

function initTheme() {
  const saved = localStorage.getItem("prob_shop_dark_mode");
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
        <span>🔥 <strong>${saleEvent.title || "Event Sale"}</strong>: Giảm ngay <strong>${activePct}%</strong> toàn bộ sản phẩm!</span>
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

  const title = (titleInput?.value || "").trim() || "Prob Shop Sale";
  const pct = Math.min(99, Math.max(0, Number(percentInput?.value) || 0));

  if (nextActive && pct <= 0) {
    showToast("Nhập số % giảm giá (1 - 99) trước khi bật event!");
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
  renderProducts(products);
  renderAdminProducts();
  showToast(
    nextActive
      ? `Đã bật "${title}" giảm ${pct}% cho toàn bộ sản phẩm!`
      : "Đã tắt Event Sale, tất cả sản phẩm trở về giá gốc!"
  );
}

// ==========================================
// 5. LẤY & HIỂN THỊ SẢN PHẨM TỪ SUPABASE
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
  renderProducts(products);
  renderAdminProducts();
}

function renderProducts(list) {
  const grid = document.getElementById("product-grid");
  if (list.length === 0) {
    grid.innerHTML = `<p style="color: var(--muted);">Chưa có sản phẩm nào trên kệ.</p>`;
    return;
  }

  const salePct = getActiveSalePercent();

  grid.innerHTML = list
    .map((p) => {
      const isSoldOut = Boolean(p.out_of_stock);
      const hasSale = !isSoldOut && salePct > 0;
      const finalPrice = getFinalPrice(p.price, salePct);

      return `
        <article class="product-card ${isSoldOut ? "is-sold-out" : ""}">
          <img src="${p.image_url || "https://placehold.co/400x300?text=Prob+Shop"}" alt="${p.title}" class="product-img" onerror="this.src='https://placehold.co/400x300?text=No+Image'" />
          <div class="product-body">
            <h3 class="product-title">${p.title}</h3>
            <p class="product-desc">${p.description || ""}</p>
            <div class="product-footer">
              <div class="price-box">
                ${
                  hasSale
                    ? `<span class="price-original">${formatVND(p.price)}</span>
                       <span class="price-sale">${formatVND(finalPrice)}</span>`
                    : `<span class="product-price">${formatVND(p.price)}</span>`
                }
              </div>
              ${
                isSoldOut
                  ? `<span class="sold-out-label">Đã hết hàng</span>`
                  : `<button type="button" class="btn btn-primary" onclick="addToCart(${p.id})">+ Thêm</button>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

// ==========================================
// 6. ADMIN PANEL: UPLOAD ẢNH, THÊM, SỬA, XÓA
// ==========================================
function renderAdminProducts() {
  const listEl = document.getElementById("admin-product-list");
  document.getElementById("admin-prod-count").textContent = products.length;

  if (products.length === 0) {
    listEl.innerHTML = `<p style="color: var(--muted); font-size:0.9rem;">Chưa có sản phẩm nào.</p>`;
    return;
  }

  const salePct = getActiveSalePercent();

  listEl.innerHTML = products
    .map((p) => {
      const isSoldOut = Boolean(p.out_of_stock);
      const hasSale = !isSoldOut && salePct > 0;
      const finalPrice = getFinalPrice(p.price, salePct);

      return `
        <div class="admin-item">
          <img src="${p.image_url || "https://placehold.co/100x100?text=No+Img"}" alt="${p.title}" />
          <div class="admin-item-info">
            <h4>${p.title}</h4>
            <span>
              ${
                hasSale
                  ? `${formatVND(finalPrice)} <span class="admin-sale-tag">-${salePct}%</span>`
                  : formatVND(p.price)
              }
              ${isSoldOut ? `<span class="admin-stock-tag">Đã hết hàng</span>` : ""}
            </span>
          </div>
          <div class="admin-item-actions">
            <button type="button" class="btn btn-sm btn-edit" onclick="startEditProduct(${p.id})">Sửa</button>
            <button type="button" class="btn btn-sm btn-delete" onclick="deleteProduct(${p.id})">Xóa</button>
          </div>
        </div>
      `;
    })
    .join("");
}

async function uploadImageToSupabase(file) {
  const fileExt = file.name.split(".").pop();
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
// 7. LOGIC GIỎ HÀNG
// ==========================================
function saveCart() {
  localStorage.setItem("prob_shop_cart", JSON.stringify(cart));
  updateCartUI();
}

window.addToCart = function (productId) {
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  if (product.out_of_stock) {
    showToast("Sản phẩm này đã hết hàng!");
    return;
  }

  const unitPrice = getFinalPrice(product.price, getActiveSalePercent());
  const existing = cart.find((item) => item.id === productId);
  if (existing) {
    existing.qty += 1;
    existing.price = unitPrice;
  } else {
    cart.push({ ...product, price: unitPrice, qty: 1 });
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

function updateCartUI() {
  const totalCount = cart.reduce((sum, item) => sum + item.qty, 0);
  document.getElementById("cart-count").textContent = totalCount;

  const cartItemsEl = document.getElementById("cart-items");
  const cartTotalEl = document.getElementById("cart-total");

  if (cart.length === 0) {
    cartItemsEl.innerHTML = `<p style="text-align:center; color: var(--muted); padding: 20px 0;">Giỏ hàng đang trống.</p>`;
    cartTotalEl.textContent = "0đ";
    return;
  }

  let totalMoney = 0;
  cartItemsEl.innerHTML = cart
    .map((item) => {
      const subTotal = item.price * item.qty;
      totalMoney += subTotal;
      return `
        <div class="cart-item">
          <div class="cart-item-info">
            <h4>${item.title}</h4>
            <span>${formatVND(item.price)} x ${item.qty} = <strong>${formatVND(subTotal)}</strong></span>
          </div>
          <div class="qty-controls">
            <button type="button" class="qty-btn" onclick="changeQty(${item.id}, -1)">-</button>
            <span>${item.qty}</span>
            <button type="button" class="qty-btn" onclick="changeQty(${item.id}, 1)">+</button>
          </div>
        </div>
      `;
    })
    .join("");

  cartTotalEl.textContent = formatVND(totalMoney);
}

// ==========================================
// 8. GỬI HÓA ĐƠN VỀ DISCORD WEBHOOK
// ==========================================
async function sendOrderToDiscord(orderData) {
  if (!CONFIG.DISCORD_WEBHOOK_URL || CONFIG.DISCORD_WEBHOOK_URL.includes("YOUR_WEBHOOK")) {
    console.warn("Chưa cấu hình DISCORD_WEBHOOK_URL trong CONFIG!");
    return;
  }

  const itemLines = orderData.items
    .map((i) => `• **${i.title}** x${i.qty} — ${formatVND(i.price * i.qty)}`)
    .join("\n");

  const payload = {
    username: "Prob Shop",
    embeds: [
      {
        title: "Bạn có đơn hàng mới Từ Prob Shop",
        color: 2450411,
        fields: [
          { name: "👤 Người đặt", value: `**${orderData.buyerName}**`, inline: true },
          { name: "💰 Tổng tiền", value: `**${formatVND(orderData.total)}**`, inline: true },
          { name: "🛒 Danh sách sản phẩm", value: itemLines },
          { name: "📝 Ghi chú", value: orderData.note || "Không có" }
        ],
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
// 9. SỰ KIỆN DOM & HOTKEY CTRL + SHIFT + U
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  await fetchSaleEvent();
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
        showToast("Đã đăng sản phẩm mới lên Prob Shop!");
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

  document.getElementById("search-input").addEventListener("input", (e) => {
    const keyword = e.target.value.toLowerCase().trim();
    const filtered = products.filter(
      (p) =>
        p.title.toLowerCase().includes(keyword) ||
        (p.description && p.description.toLowerCase().includes(keyword))
    );
    renderProducts(filtered);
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

    const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const orderData = {
      buyerName: document.getElementById("buyer-name").value.trim(),
      note: document.getElementById("buyer-note").value.trim(),
      items: [...cart],
      total
    };

    try {
      await sendOrderToDiscord(orderData);

      cart = [];
      saveCart();
      e.target.reset();
      document.getElementById("cart-modal").classList.add("hidden");

      document.getElementById("success-message").innerHTML =
        `Hóa đơn của <strong>${orderData.buyerName}</strong> (<strong>${formatVND(total)}</strong>) đã được ghi nhận. Khi nào bọn mình gặp nhau thì nhận nhé!`;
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
