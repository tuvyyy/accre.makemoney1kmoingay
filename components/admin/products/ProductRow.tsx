"use client";

import { CopyPlus, Database, ExternalLink, Eye, Flame, Globe, MoreHorizontal, PackagePlus, Pencil, RefreshCw, Send, Trash2, TriangleAlert } from "lucide-react";
import { useRef } from "react";
import { shortTerm } from "@/lib/warranty";
import { formatCurrency } from "@/lib/utils";
import type { Product } from "@/types/products";
import { hasKnownProductCost, productAttentionReason, productProviderCode, productProviderName, productStockText } from "./product-helpers";
import s from "./catalog.module.css";

export type ProductActions = {
  onCreateOwn: (product: Product) => void;
  canEdit: boolean;
  canSync: boolean;
  onDelete: (product: Product) => void;
  onEdit: (product: Product, tab?: "SHOP" | "SOURCE") => void;
  onFeatured: (product: Product) => void;
  onManageInventory: (product: Product) => void;
  onSelect: (product: Product, selected: boolean) => void;
  onSync: (code: string) => void;
  onVisibility: (product: Product) => void;
};

type RowProps = ProductActions & { own: boolean; mixed: boolean; selectable: boolean; product: Product; busy: boolean; checked: boolean };

function listingName(product: Product) {
  const usage = product.warranty_terms?.usage;
  return usage ? product.name + " · Gói " + shortTerm(usage) : product.name;
}

function RowMenu({ product, busy, onCreateOwn, own, canEdit, canSync, onEdit, onSync, onDelete, onFeatured }: RowProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  return <div className={s.actions}>
    <button type="button" disabled={busy} onClick={() => onEdit(product)}
      aria-label={(canEdit ? "Chỉnh sửa " : "Xem ") + listingName(product)}>
      {canEdit ? <Pencil size={14}/> : <Eye size={15}/>}{canEdit ? "Sửa" : "Xem"}
    </button>
    <details ref={menu} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={event => {
      if (event.key === "Escape") {
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }
    }}>
      <summary aria-label={"Thao tác khác cho " + listingName(product)}><MoreHorizontal size={17}/></summary>
      <div className={s.menu} onClick={() => { if (menu.current) menu.current.open = false; }}>
        <a href={`/products?product=${encodeURIComponent(product.slug)}`} rel="noreferrer" target="_blank">
          <ExternalLink size={15}/>Xem trên shop
        </a>
        {canEdit && <button disabled={busy} type="button" onClick={() => onFeatured(product)}>
          <Flame size={15}/>{product.is_featured ? "Bỏ bán chạy" : "Đánh dấu bán chạy"}
        </button>}
        {!own && <>
          {canEdit && <button type="button" disabled={busy} onClick={() => onCreateOwn(product)}><CopyPlus size={15}/>Tạo bản tự làm</button>}
          <button type="button" onClick={() => onEdit(product, "SOURCE")}><Database size={15}/>Thông tin nguồn</button>
          {canSync && <button type="button" disabled={busy} onClick={() => onSync(productProviderCode(product))}>
            <RefreshCw size={15}/>Đồng bộ nguồn
          </button>}
        </>}
        {own && canEdit && <button type="button" disabled={busy} className={s.danger} onClick={() => onDelete(product)}>
          <Trash2 size={15}/>Xóa sản phẩm
        </button>}
      </div>
    </details>
  </div>;
}

function Price({ product, own }: { product: Product; own: boolean }) {
  const cost = hasKnownProductCost(product) ? product.cost_price : null;
  const profit = cost === null ? null : product.sell_price - cost;
  const margin = profit !== null && product.sell_price > 0 ? (100 * profit / product.sell_price).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : null;
  return <td className={s.price}>
    <strong>{formatCurrency(product.sell_price)}</strong>
    {own && product.compare_at_price != null && product.compare_at_price > product.sell_price &&
      <del>{formatCurrency(product.compare_at_price)}</del>}
    {!own && <>
      <small>Vốn {cost === null ? "chưa rõ" : formatCurrency(cost)}</small>
      {profit !== null && <small className={profit > 0 ? s.good : s.danger}>
        {profit > 0 ? "+" : ""}{formatCurrency(profit)}{margin !== null && " · " + margin + "%"}
      </small>}
    </>}
  </td>;
}

export function ProductRow(props: RowProps) {
  const { product, own, mixed, selectable, checked, canEdit, busy, onSelect, onVisibility, onManageInventory, onEdit } = props;
  const local = product.fulfillment_mode === "LOCAL_INVENTORY";
  const warning = productAttentionReason(product);
  const web = product.show_on_web !== false;
  const stock = productStockText(product);
  const initial = Array.from(product.name.trim())[0] ?? "·";
  const code = Array.from(product.name.slice(0, 8)).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const color = ["var(--jade)", "var(--sky)", "var(--iris)", "#d88036", "#db627a"][code % 5];
  return <tr data-selected={checked}>
    {selectable && <td className={s.check}>
      <input aria-label={"Chọn " + listingName(product)} checked={checked} disabled={busy}
        onChange={event => onSelect(product, event.target.checked)} type="checkbox"/>
    </td>}
    <td className={s.identity}>
      <button type="button" onClick={() => onEdit(product)} disabled={busy}>
        <span className={s.avatar} style={{color}} aria-hidden>{initial.toLocaleUpperCase("vi")}</span>
        <span>
          <span className={s.productTitle}>
            <strong title={product.name}>{product.name}{product.is_featured && <Flame aria-label="Bán chạy" size={14}/>}</strong>
            {product.warranty_terms?.usage && <span className={s.packageTerm}>Gói {shortTerm(product.warranty_terms.usage)}</span>}
          </span>
          {mixed && <span className={s.origin} data-own={own}>
            {own ? "Kho của tôi" : "API · " + productProviderName(product)}
          </span>}
          <small>{mixed ? (product.warranty_policy || "Không bảo hành") + " · " + (own ? product.slug : product.external_product_id ?? product.slug)
            : own ? (product.checkout_input_mode === "EMAIL" ? "Khách nhập email" : "Giao trực tiếp") + " · " + (product.warranty_policy || "Không bảo hành")
            : productProviderName(product) + " · " + (product.external_product_id ?? product.slug)}</small>
        </span>
      </button>
      {warning && <small className={s.warning}><TriangleAlert size={13}/>{warning}</small>}
    </td>
    <Price product={product} own={own}/>
    <td className={s.stock}>
      <strong className={product.stock_status === "OUT_OF_STOCK" ? s.danger : undefined}>
        {own && !local ? "Thủ công" : stock === "—" ? "Chưa rõ" : stock}
      </strong>
      {own && canEdit && <button type="button" disabled={busy} onClick={() => onManageInventory(product)}>
        <PackagePlus size={14}/>{local ? "Quản lý kho" : "Bật kho tự động"}
      </button>}
      {!own && typeof product.stock_quantity === "number" && <small>{product.stock_status === "OUT_OF_STOCK" ? "Hết hàng" : "Tại nguồn"}</small>}
    </td>
    <td className={s.channels}>
      {web && <span><Globe size={13}/>Web</span>}
      {product.show_on_telegram && <span><Send size={13}/>Telegram</span>}
      {!web && !product.show_on_telegram && <small>Chưa chọn</small>}
    </td>
    <td className={s.status}>
      <button type="button" role="switch" aria-checked={product.is_active} aria-label={"Mở bán " + listingName(product) + (mixed ? " · " + productProviderName(product) : "")}
        disabled={busy || !canEdit} onClick={() => onVisibility(product)}>
        <i/>{product.is_active ? "Đang bán" : "Đang ẩn"}
      </button>
    </td>
    <td className={s.last}><RowMenu {...props}/></td>
  </tr>;
}
