import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, posix, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { editKeyOf } from "@/lib/auth/page-tabs";
import { ADMIN_PERMISSIONS, applyRequires, isPermission, type Permission } from "@/lib/auth/permissions";
import { firstWrite, GUARD_KIND, kindOf, onEveryPath, refusalLeaves, returnsBefore, type RefusalLeaves } from "./guard-use";
import { refundPathsIn, STAFF_REFUND_PATHS } from "./refund-paths";

const S = "app/[lang]/settings";

type Part = {
  readonly paths: readonly string[];
  readonly view: Permission;
  readonly edit: Permission;
  readonly optional?: true;
  readonly only?: readonly string[];
};

type PageRow = {
  readonly page: string;
  readonly view: Permission;
  readonly edit: Permission | null;
  readonly paths: readonly string[];
  readonly tabs?: readonly Part[];
  readonly reads?: readonly string[];
  readonly writeGets?: readonly string[];
  readonly finds?: readonly string[];
  readonly customer?: readonly string[];
  readonly staff?: readonly string[];
  readonly refunds?: readonly string[];
};

const ANALYTICS = `${S}/analytics`;
const CAMPAIGNS = `${S}/campaigns`;

const PAGES: readonly PageRow[] = [
  {
    page: "Customers",
    view: "customers",
    edit: "customers-edit",
    paths: ["app/api/shop/customers", "app/api/settings/customers", `${S}/customers`],
    finds: [
      "app/api/shop/customers/route.ts POST",
      "app/api/shop/customers/[id]/route.ts PATCH",
      "app/api/shop/customers/[id]/addresses/route.ts POST",
      "app/api/shop/customers/[id]/notes/route.ts POST",
      "app/api/shop/customers/[id]/notes/[noteId]/route.ts DELETE",
      "app/api/shop/customers/[id]/marketing-consent/route.ts POST",
      "app/api/shop/customers/[id]/followups/route.ts POST",
      "app/api/shop/customers/[id]/followups/[followupId]/route.ts PATCH",
      "app/api/shop/customers/[id]/followups/[followupId]/route.ts DELETE",
      "app/api/settings/customers/segments/route.ts POST",
      "app/api/settings/customers/segments/[segmentId]/route.ts PATCH",
      "app/api/settings/customers/google-reviews/[reviewId]/link/route.ts POST",
      "app/api/settings/customers/google-reviews/[reviewId]/link/route.ts DELETE",
      "app/api/settings/customers/google-reviews/[reviewId]/rejections/route.ts POST",
    ],
  },
  {
    page: "General",
    view: "api-configs",
    edit: "api-configs-edit",
    paths: [
      `${S}/general`,
      "app/api/settings/api-configs",
      "app/api/settings/claude-key",
      "app/api/settings/ai-writing",
      "app/api/settings/chat-ai",
    ],
    finds: [
      "app/api/settings/api-configs/route.ts POST",
      "app/api/settings/api-configs/route.ts PATCH",
      "app/api/settings/api-configs/route.ts DELETE",
      "app/api/settings/claude-key/route.ts PUT",
      "app/api/settings/claude-key/route.ts DELETE",
      "app/api/settings/ai-writing/route.ts PUT",
      "app/api/settings/chat-ai/route.ts PUT",
    ],
  },
  {
    page: "Users & permissions",
    view: "users",
    edit: "users-edit",
    paths: [`${S}/users`, "app/api/admin/users", "app/api/staff", "app/api/social-inbox"],
    tabs: [
      { paths: ["app/api/admin/roles"], view: "users-roles", edit: "users-roles-edit" },
      { paths: [`${S}/users/staff-work-actions.ts`], view: "users-staff-work", edit: "users-staff-work", optional: true },
    ],
    writeGets: ["app/api/social-inbox/tiktok/connect/route.ts GET", "app/api/social-inbox/tiktok/callback/route.ts GET"],
    finds: [
      "app/api/admin/users/route.ts POST",
      "app/api/admin/users/[id]/route.ts PATCH",
      "app/api/admin/users/[id]/route.ts DELETE",
      "app/api/admin/users/[id]/resend-invite/route.ts POST",
      "app/api/staff/route.ts POST",
      "app/api/staff/[id]/route.ts PATCH",
      "app/api/staff/telegram-operators/route.ts POST",
      "app/api/staff/telegram-operators/[id]/route.ts PATCH",
      "app/api/staff/telegram-operators/[id]/route.ts DELETE",
      "app/api/staff/telegram-operators/preview/route.ts POST",
      "app/api/social-inbox/meta/connect/route.ts POST",
      "app/api/social-inbox/tiktok/connect/route.ts GET",
      "app/api/social-inbox/tiktok/callback/route.ts GET",
      "app/api/admin/roles/route.ts POST",
      "app/api/admin/roles/[id]/route.ts PATCH",
      "app/api/admin/roles/[id]/route.ts DELETE",
    ],
  },
  {
    page: "Appointments",
    view: "appointments",
    edit: "appointments-edit",
    paths: [`${S}/appointments`, "app/api/settings/appointments", "app/api/settings/readjustments"],
    finds: [
      "app/api/settings/appointments/route.ts PUT",
      "app/api/settings/appointments/locations/route.ts PATCH",
      "app/api/settings/appointments/blocks/route.ts POST",
      "app/api/settings/appointments/blocks/route.ts DELETE",
      "app/api/settings/readjustments/[id]/route.ts POST",
    ],
  },
  {
    page: "Products",
    view: "products",
    edit: "products-edit",
    paths: [`${S}/products`, "app/api/shop/products", "app/api/stripe/sync", "app/api/shop/reviews/[id]"],
    tabs: [{ paths: [`${S}/categories`, "app/api/shop/categories"], view: "products", edit: "categories" }],
    finds: [
      `${S}/products/actions.ts deleteProduct`,
      `${S}/products/actions.ts deleteProducts`,
      `${S}/products/actions.ts syncProductsFromInventory`,
      "app/api/shop/products/[id]/route.ts PATCH",
      "app/api/shop/products/[id]/route.ts DELETE",
      "app/api/shop/products/[id]/ai/route.ts POST",
      "app/api/shop/products/[id]/images/route.ts POST",
      "app/api/shop/products/[id]/images/[imageId]/route.ts DELETE",
      "app/api/shop/products/[id]/images/reorder/route.ts PUT",
      "app/api/shop/products/[id]/variants/route.ts POST",
      "app/api/shop/products/[id]/variants/[variantId]/route.ts PATCH",
      "app/api/shop/products/[id]/variants/[variantId]/route.ts DELETE",
      "app/api/shop/products/from-inventory/route.ts POST",
      "app/api/shop/products/listings/route.ts PATCH",
      "app/api/shop/products/resync-prices/route.ts POST",
      "app/api/shop/products/sync-inventory/route.ts POST",
      "app/api/stripe/sync/route.ts POST",
      "app/api/shop/reviews/[id]/route.ts PATCH",
      "app/api/shop/reviews/[id]/route.ts DELETE",
      `${S}/categories/actions.ts deleteCategory`,
      `${S}/categories/actions.ts reorderCategories`,
      "app/api/shop/categories/route.ts POST",
      "app/api/shop/categories/[id]/route.ts PATCH",
      "app/api/shop/categories/[id]/route.ts DELETE",
      "app/api/shop/categories/reorder/route.ts PUT",
    ],
  },
  {
    page: "Configure",
    view: "configure",
    edit: "configure-edit",
    paths: [
      `${S}/inventory/configure`,
      `${S}/product-builder/mappings`,
      `${S}/product-builder/dimensions`,
      `${S}/product-builder/soft-body`,
      `${S}/product-builder/filling-visuals`,
    ],
    finds: [
      `${S}/inventory/configure/save/route.ts POST`,
      `${S}/inventory/configure/templates/route.ts POST`,
      `${S}/inventory/configure/templates/route.ts DELETE`,
      `${S}/inventory/configure/templates/[templateId]/route.ts PUT`,
      `${S}/inventory/configure/templates/[templateId]/fork/route.ts POST`,
      `${S}/inventory/configure/templates/apply/route.ts POST`,
      `${S}/inventory/configure/unpromoted/route.ts POST`,
      `${S}/product-builder/mappings/route.ts POST`,
      `${S}/product-builder/mappings/route.ts DELETE`,
      `${S}/product-builder/dimensions/route.ts POST`,
      `${S}/product-builder/dimensions/route.ts DELETE`,
      `${S}/product-builder/soft-body/route.ts POST`,
      `${S}/product-builder/soft-body/route.ts DELETE`,
      `${S}/product-builder/filling-visuals/route.ts POST`,
      `${S}/product-builder/filling-visuals/route.ts DELETE`,
    ],
  },
  {
    page: "Rules Engine",
    view: "rules-engine",
    edit: "rules-engine-edit",
    paths: [`${S}/product-builder/rules-engine`, "app/api/settings/rules-engine"],
    reads: ["app/api/settings/rules-engine/[flow]/evaluate/route.ts POST"],
    finds: [
      "app/api/settings/rules-engine/[flow]/route.ts PUT",
      "app/api/settings/rules-engine/[flow]/publish/route.ts POST",
      "app/api/settings/rules-engine/[flow]/versions/[id]/restore/route.ts POST",
    ],
  },
  {
    page: "Shipping",
    view: "shipping",
    edit: "shipping-edit",
    paths: [
      `${S}/shipping`,
      "app/api/shop/shipping/route.ts",
      "app/api/shop/shipping/[id]",
      "app/api/shop/shipping/settings/test",
    ],
    tabs: [
      {
        paths: [`${S}/shipping/couriers`, "app/api/settings/easyship", "app/api/shop/shipping/settings/route.ts"],
        view: "shipping-couriers",
        edit: "shipping-couriers-edit",
      },
    ],
    reads: ["app/api/shop/shipping/settings/test/route.ts POST"],
    finds: [
      "app/api/shop/shipping/route.ts POST",
      "app/api/shop/shipping/[id]/route.ts PATCH",
      "app/api/shop/shipping/[id]/route.ts DELETE",
      "app/api/settings/easyship/route.ts PUT",
      "app/api/settings/easyship/route.ts POST",
      "app/api/shop/shipping/settings/route.ts PUT",
    ],
  },
  {
    page: "Analytics",
    view: "analytics",
    edit: "analytics-edit",
    paths: [ANALYTICS],
    reads: [
      `${ANALYTICS}/actions.ts getSalesReport`,
      `${ANALYTICS}/actions.ts getMpConfigMetricsBreakdown`,
      `${ANALYTICS}/actions.ts getInventoryMovementWaterfall`,
      `${ANALYTICS}/actions.ts getProspectJourneyTransitions`,
      `${ANALYTICS}/actions.ts getProspectJourneyNodeDetails`,
      `${ANALYTICS}/actions.ts getProspectJourneyFlow`,
      `${ANALYTICS}/ai-chat-actions.ts getAiChatFigures`,
      `${ANALYTICS}/drop-off-actions.ts getDropOffReasons`,
      `${ANALYTICS}/google-ads-actions.ts getGoogleAdsReport`,
      `${ANALYTICS}/links-actions.ts getAuthority`,
      `${ANALYTICS}/links-actions.ts getReferringDomains`,
      `${ANALYTICS}/retention-actions.ts getRetention`,
      `${ANALYTICS}/seo-actions.ts getSearchVisibility`,
      `${ANALYTICS}/seo-actions.ts getChannelMix`,
      `${ANALYTICS}/seo-actions.ts getCrawlerActivity`,
      `${ANALYTICS}/seo-actions.ts getSeoAnnotations`,
      `${ANALYTICS}/seo-actions.ts getSearchQueries`,
      `${ANALYTICS}/seo-actions.ts getPageIndexing`,
      `${ANALYTICS}/seo-actions.ts getAiAnswers`,
      `${ANALYTICS}/site-health-actions.ts getSiteHealth`,
      `${ANALYTICS}/site-health-actions.ts getPageSpeed`,
      `${ANALYTICS}/site-health-actions.ts getBingVisibility`,
      `${ANALYTICS}/site-health-actions.ts getStrikingDistance`,
      `${ANALYTICS}/star-catch-actions.ts getStarCatchFigures`,
      `${ANALYTICS}/unsubscribe-reasons-actions.ts getUnsubscribeReasons`,
    ],
    finds: [
      `${ANALYTICS}/seo-actions.ts createSeoAnnotation`,
      `${ANALYTICS}/seo-actions.ts deleteSeoAnnotation`,
      `${ANALYTICS}/seo-actions.ts addTargetQuery`,
      `${ANALYTICS}/seo-actions.ts removeTargetQuery`,
      `${ANALYTICS}/seo-actions.ts importAiReports`,
      `${ANALYTICS}/links-actions.ts addCompetitor`,
      `${ANALYTICS}/links-actions.ts removeCompetitor`,
    ],
  },
  {
    page: "Page Builder",
    view: "page-builder",
    edit: "page-builder-edit",
    paths: [
      `${S}/page-builder`,
      "app/[lang]/page-builder-preview",
      "app/api/landing-sections",
      "app/api/slide-in-sections",
      "app/api/tiktok",
    ],
    finds: [
      "app/api/landing-sections/route.ts POST",
      "app/api/landing-sections/[id]/route.ts PATCH",
      "app/api/landing-sections/[id]/route.ts DELETE",
      "app/api/landing-sections/history/route.ts POST",
      "app/api/landing-sections/publish/route.ts POST",
      "app/api/landing-sections/publish/route.ts DELETE",
      "app/api/landing-sections/reorder/route.ts PUT",
      "app/api/slide-in-sections/[page]/[slug]/route.ts PATCH",
      "app/api/slide-in-sections/[page]/history/route.ts POST",
      "app/api/slide-in-sections/[page]/publish/route.ts POST",
      "app/api/slide-in-sections/[page]/publish/route.ts DELETE",
      "app/api/slide-in-sections/[page]/reorder/route.ts PUT",
      "app/api/tiktok/resolve/route.ts POST",
    ],
  },
  {
    page: "Partners",
    view: "partners",
    edit: "partners-edit",
    paths: [`${S}/partners`, "app/api/partners", "app/api/partners-page"],
    finds: [
      "app/api/partners/route.ts POST",
      "app/api/partners/[id]/route.ts PATCH",
      "app/api/partners/[id]/route.ts DELETE",
      "app/api/partners/reorder/route.ts PUT",
      "app/api/partners-page/route.ts PATCH",
      `${S}/partners/hide/page.tsx hide`,
    ],
  },
  {
    page: "Partner applications",
    view: "partner-applications",
    edit: "partner-applications-edit",
    paths: [`${S}/partner-applications`],
    finds: [
      `${S}/partner-applications/actions.ts approveApplication`,
      `${S}/partner-applications/actions.ts rejectApplication`,
    ],
  },
  {
    page: "Partner commissions",
    view: "partner-commissions",
    edit: "partner-commissions-edit",
    paths: [`${S}/partner-commissions`, "components/partner/milestone-rungs-actions.ts"],
    finds: [
      `${S}/partner-commissions/actions.ts updatePartnerTerms`,
      `${S}/partner-commissions/payout-actions.ts recordPayoutAction`,
      `${S}/partner-commissions/self-purchase-actions.ts upsertSelfPurchaseRate`,
      "components/partner/milestone-rungs-actions.ts upsertMilestoneRung",
    ],
  },
  {
    page: "Blogs",
    view: "blogs",
    edit: "blogs-edit",
    paths: [`${S}/blogs`, "app/api/blogs"],
    finds: [
      "app/api/blogs/route.ts POST",
      "app/api/blogs/[id]/route.ts PATCH",
      "app/api/blogs/[id]/route.ts DELETE",
      `${S}/blogs/actions.ts deleteBlog`,
      `${S}/blogs/actions.ts updateBlogStatus`,
    ],
  },
  {
    page: "FAQ",
    view: "faq",
    edit: "faq-edit",
    paths: [`${S}/faq`, "app/api/faq", "app/api/page-faq"],
    finds: [
      "app/api/faq/categories/route.ts POST",
      "app/api/faq/categories/[id]/route.ts PATCH",
      "app/api/faq/categories/[id]/route.ts DELETE",
      "app/api/faq/categories/reorder/route.ts PUT",
      "app/api/faq/items/route.ts POST",
      "app/api/faq/items/[id]/route.ts PATCH",
      "app/api/faq/items/[id]/route.ts DELETE",
      "app/api/faq/items/reorder/route.ts PUT",
      "app/api/page-faq/sets/route.ts POST",
      "app/api/page-faq/sets/[id]/route.ts PATCH",
      "app/api/page-faq/items/route.ts POST",
      "app/api/page-faq/items/[id]/route.ts PATCH",
      "app/api/page-faq/items/[id]/route.ts DELETE",
      "app/api/page-faq/items/reorder/route.ts PUT",
    ],
  },
  {
    page: "Forms",
    view: "forms",
    edit: "forms-edit",
    paths: [`${S}/forms`, "app/api/settings/forms"],
    finds: ["app/api/settings/forms/discovery-source/route.ts PUT"],
  },
  {
    page: "Media",
    view: "media",
    edit: "media-edit",
    paths: [`${S}/media`, "app/api/media", "app/api/media-assets", "app/api/media-folders", "app/api/site-settings"],
    finds: [
      "app/api/media/route.ts POST",
      "app/api/media/[path]/route.ts DELETE",
      "app/api/media/replace/route.ts POST",
      "app/api/media/import/drive/route.ts POST",
      "app/api/media-assets/route.ts POST",
      "app/api/media-assets/[id]/route.ts PATCH",
      "app/api/media-assets/[id]/route.ts DELETE",
      "app/api/media-assets/[id]/reimport/route.ts POST",
      "app/api/media-assets/bulk/route.ts POST",
      "app/api/media-assets/fingerprint/route.ts POST",
      "app/api/media-assets/merge/route.ts POST",
      "app/api/media-folders/route.ts POST",
      "app/api/media-folders/[id]/route.ts PATCH",
      "app/api/media-folders/[id]/route.ts DELETE",
      "app/api/site-settings/route.ts PUT",
      "app/api/site-settings/route.ts DELETE",
    ],
  },
  {
    page: "Results",
    view: "results",
    edit: "results-edit",
    paths: [
      `${S}/results`,
      "app/api/results",
      "app/api/mp-config/responses",
      "app/api/mp-config/photos",
      "app/api/mp-config/assist-link",
    ],
    writeGets: ["app/api/results/[id]/card-request/route.ts GET"],
    customer: [
      "app/api/results/[id]/accept/route.ts POST",
      "app/api/results/[id]/decline/route.ts POST",
      "app/api/results/[id]/card-hold/route.ts POST",
      "app/api/results/[id]/reorder/route.ts POST",
      "app/api/results/[id]/finish/route.ts POST",
      "app/api/results/hold/route.ts POST",
      "app/api/mp-config/responses/route.ts POST",
      "app/api/mp-config/photos/route.ts POST",
    ],
    staff: [
      "app/api/results/[id]/finish/route.ts POST",
      "app/api/mp-config/responses/route.ts POST",
      "app/api/mp-config/photos/route.ts POST",
    ],
    finds: [
      "app/api/results/[id]/assign/route.ts POST",
      "app/api/results/[id]/cancel/route.ts POST",
      "app/api/results/[id]/card-request/route.ts GET",
      "app/api/results/[id]/card-request/route.ts POST",
      "app/api/results/[id]/customer/route.ts POST",
      "app/api/results/[id]/customer/unlink/route.ts POST",
      "app/api/results/[id]/filling-mix/route.ts POST",
      "app/api/results/[id]/finish-order/route.ts POST",
      "app/api/results/[id]/paid-in-store/route.ts POST",
      "app/api/results/[id]/reconfigure/route.ts POST",
      "app/api/results/[id]/request-payment/route.ts POST",
      "app/api/results/archive/route.ts POST",
      "app/api/results/sla-settings/route.ts PUT",
      "app/api/mp-config/responses/[id]/route.ts DELETE",
      "app/api/mp-config/assist-link/route.ts POST",
    ],
  },
  {
    page: "Orders",
    view: "orders",
    edit: "orders-edit",
    paths: [`${S}/orders`, "app/api/shop/orders", "app/api/staff-orders"],
    refunds: refundPathsIn("app/api/shop/orders"),
    finds: [
      "app/api/shop/orders/[id]/route.ts PATCH",
      "app/api/shop/orders/[id]/fulfill/route.ts POST",
      "app/api/shop/orders/[id]/collect/route.ts POST",
      "app/api/shop/orders/[id]/deduct-stock/route.ts POST",
      "app/api/shop/orders/[id]/restock/route.ts POST",
      "app/api/shop/orders/[id]/easyship/route.ts POST",
      "app/api/shop/orders/[id]/easyship/rates/route.ts POST",
      "app/api/shop/orders/[id]/invoice/route.ts POST",
      "app/api/shop/orders/[id]/mp-config-link/route.ts POST",
      "app/api/shop/orders/[id]/mp-config-link/route.ts DELETE",
      "app/api/shop/orders/[id]/timeline/route.ts POST",
      "app/api/staff-orders/route.ts POST",
      "app/api/staff-orders/quote/route.ts POST",
      "app/api/staff-orders/from-result/route.ts POST",
      "app/api/staff-orders/[id]/mark-paid/route.ts POST",
      "app/api/staff-orders/[id]/send/route.ts POST",
    ],
  },
  {
    page: "Returns / RMA",
    view: "returns",
    edit: "returns-edit",
    paths: [`${S}/rma`],
    refunds: refundPathsIn(`${S}/rma`),
    finds: [
      `${S}/rma/actions.ts saveAdminNote`,
      `${S}/rma/actions.ts approveRma`,
      `${S}/rma/actions.ts rejectRma`,
      `${S}/rma/actions.ts sendInstructions`,
      `${S}/rma/actions.ts markReceived`,
      `${S}/rma/actions.ts completeReturn`,
      `${S}/rma/actions.ts approveRmaForm`,
      `${S}/rma/actions.ts rejectRmaForm`,
      `${S}/rma/actions.ts sendInstructionsForm`,
      `${S}/rma/actions.ts markReceivedForm`,
      `${S}/rma/actions.ts completeReturnForm`,
      `${S}/rma/actions.ts saveAdminNoteForm`,
    ],
  },
  {
    page: "Email campaigns",
    view: "campaigns",
    edit: "campaigns-edit",
    paths: [CAMPAIGNS, "app/api/campaigns"],
    tabs: [
      {
        paths: [`${CAMPAIGNS}/actions.ts`],
        only: ["planCampaignWave", "sendCampaignBatchAction", "changeKeepSending", "completeCampaignAction"],
        view: "campaigns",
        edit: "campaigns-send",
      },
    ],
    reads: [
      `${CAMPAIGNS}/actions.ts listPastCampaignsAction`,
      `${CAMPAIGNS}/actions.ts findWantedSegmentAction`,
      `${CAMPAIGNS}/actions.ts previewStarters`,
      `${CAMPAIGNS}/actions.ts previewCampaign`,
      `${CAMPAIGNS}/actions.ts findCampaignProducts`,
      `${CAMPAIGNS}/actions.ts describeCampaignProducts`,
      `${CAMPAIGNS}/actions.ts checkCampaignReadiness`,
      `${CAMPAIGNS}/funnel/actions.ts renderFunnelEmails`,
    ],
    finds: [
      `${CAMPAIGNS}/actions.ts saveCampaign`,
      `${CAMPAIGNS}/actions.ts duplicateCampaign`,
      `${CAMPAIGNS}/actions.ts archiveCampaignAction`,
      `${CAMPAIGNS}/actions.ts placeCampaignImage`,
      `${CAMPAIGNS}/actions.ts sendCampaignTestAction`,
      `${CAMPAIGNS}/actions.ts planCampaignWave`,
      `${CAMPAIGNS}/actions.ts sendCampaignBatchAction`,
      `${CAMPAIGNS}/actions.ts changeKeepSending`,
      `${CAMPAIGNS}/actions.ts completeCampaignAction`,
      `${CAMPAIGNS}/ai-actions.ts keepAiDraft`,
      `${CAMPAIGNS}/funnel/arrange-actions.ts moveFunnelEmail`,
      `${CAMPAIGNS}/funnel/arrange-actions.ts addPlaybookDraft`,
      "app/api/campaigns/ai-draft/route.ts POST",
      "app/api/campaigns/ai-refine/route.ts POST",
      "app/api/campaigns/ai-translate/route.ts POST",
    ],
  },
  {
    page: "Email templates",
    view: "email-templates",
    edit: "email-templates-edit",
    paths: [`${S}/email-templates`],
    reads: [`${S}/email-templates/actions.ts previewEmailCopy`],
    finds: [
      `${S}/email-templates/actions.ts saveEmailCopy`,
      `${S}/email-templates/actions.ts resetEmailCopy`,
      `${S}/email-templates/actions.ts sendEmailCopyTest`,
    ],
  },
  {
    page: "Inventory",
    view: "inventory",
    edit: "inventory-edit",
    paths: [`${S}/inventory/actions.ts`, `${S}/inventory/page.tsx`],
    reads: [
      `${S}/inventory/actions.ts listTemplates`,
      `${S}/inventory/actions.ts listFillingTemplates`,
      `${S}/inventory/actions.ts listInventoryItemUses`,
      `${S}/inventory/actions.ts getItemImageUrls`,
      `${S}/inventory/actions.ts getInventoryCostingState`,
      `${S}/inventory/actions.ts getComposedProductImageUrls`,
    ],
    finds: [
      `${S}/inventory/actions.ts sellPart`,
      `${S}/inventory/actions.ts receiveStock`,
      `${S}/inventory/actions.ts saveStockLines`,
      `${S}/inventory/actions.ts setThreshold`,
      `${S}/inventory/actions.ts sellCart`,
      `${S}/inventory/actions.ts deleteInventoryItem`,
      `${S}/inventory/actions.ts renameInventoryItem`,
      `${S}/inventory/actions.ts setItemsPrimaryImage`,
      `${S}/inventory/actions.ts setComposedProductImage`,
      `${S}/inventory/actions.ts addInventoryItem`,
    ],
  },
  {
    page: "Costings",
    view: "costings",
    edit: "costings-edit",
    paths: [`${S}/costings`, "app/api/settings/service-fees"],
    finds: [`${S}/costings/save/route.ts POST`],
  },
  {
    page: "Discounts",
    view: "discounts",
    edit: "discounts-edit",
    paths: [`${S}/discounts`, "app/api/shop/coupons", "app/api/settings/discounts"],
    finds: [
      "app/api/shop/coupons/route.ts POST",
      "app/api/shop/coupons/[id]/route.ts PATCH",
      "app/api/shop/coupons/[id]/route.ts DELETE",
      "app/api/settings/discounts/points/route.ts PUT",
      "app/api/settings/discounts/points/past-purchases/route.ts POST",
      `${S}/discounts/actions.ts deleteCoupon`,
      `${S}/discounts/actions.ts toggleCouponActive`,
    ],
  },
  { page: "Audit log", view: "audit-log", edit: null, paths: [`${S}/audit-log`] },
  { page: "Documentation", view: "docs", edit: null, paths: [`${S}/docs`] },
];

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SINGLE_KEY_GUARDS = new Set(["requireAdmin", "requireAdminContext", "assertAdmin", "requireBearerOrAdmin"]);
const KEY_ARGUMENT: Readonly<Record<string, number>> = { requireBearerOrAdmin: 2 };
const RESULT_ACCESS = "requireResultAccess";

type Guard = { fn: string; keys: string[]; enforced: boolean; why?: string };
type WritePath = {
  name: string;
  kind: "route" | "action";
  line: number;
  guards: Guard[];
  unreadable?: string;
};

type Fn = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | ts.MethodDeclaration;
type Module = {
  readonly file: string;
  readonly sf: ts.SourceFile;
  readonly locals: Map<string, Fn>;
  readonly strings: Map<string, string>;
  readonly imports: Map<string, { file: string; name: string }>;
  readonly exports: Map<string, string>;
};
type Read = (file: string) => string | undefined;
type GuardFound = { fn: string; keys: string[]; leaves: RefusalLeaves | null; misplaced?: string; skippable?: string };

const isFunctionLike = (n: ts.Node | undefined): n is ts.ArrowFunction | ts.FunctionExpression =>
  !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n));

const exported = (n: ts.Node) =>
  ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

const isDefault = (n: ts.Node) =>
  ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);

function startsWithUseServer(statements: readonly ts.Statement[]): boolean {
  for (const s of statements) {
    if (!ts.isExpressionStatement(s) || !ts.isStringLiteral(s.expression)) return false;
    if (s.expression.text === "use server") return true;
  }
  return false;
}

const RESOLVE_AS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

function parseModule(file: string, src: string, read: Read): Module {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const mod: Module = { file, sf, locals: new Map(), strings: new Map(), imports: new Map(), exports: new Map() };
  const resolve = (spec: string): string | null => {
    const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? posix.join(posix.dirname(file), spec) : null;
    return base === null ? null : (RESOLVE_AS.map((ext) => base + ext).find((f) => read(f) !== undefined) ?? null);
  };
  for (const s of sf.statements) {
    if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.importClause && !s.importClause.isTypeOnly) {
      const from = resolve(s.moduleSpecifier.text);
      const bindings = s.importClause.namedBindings;
      if (!from) continue;
      if (s.importClause.name) mod.imports.set(s.importClause.name.text, { file: from, name: "default" });
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) if (!el.isTypeOnly) mod.imports.set(el.name.text, { file: from, name: (el.propertyName ?? el.name).text });
      }
    } else if (ts.isFunctionDeclaration(s)) {
      const local = s.name?.text ?? "default";
      mod.locals.set(local, s);
      if (exported(s)) mod.exports.set(isDefault(s) ? "default" : local, local);
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        let init = d.initializer;
        if (init && ts.isAsExpression(init)) init = init.expression;
        if (isFunctionLike(init)) mod.locals.set(d.name.text, init);
        else if (init && ts.isStringLiteralLike(init)) mod.strings.set(d.name.text, init.text);
        if (exported(s)) mod.exports.set(d.name.text, d.name.text);
      }
    } else if (ts.isExportDeclaration(s) && !s.isTypeOnly && !s.moduleSpecifier && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const el of s.exportClause.elements) if (!el.isTypeOnly) mod.exports.set(el.name.text, (el.propertyName ?? el.name).text);
    }
  }
  return mod;
}

const DISK = new Map<string, string | undefined>();
const readDisk: Read = (file) => {
  if (!DISK.has(file)) {
    const full = join(process.cwd(), file);
    DISK.set(file, existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : undefined);
  }
  return DISK.get(file);
};

function guardReader(read: Read) {
  const modules = new Map<string, Module | null>();
  const load = (file: string): Module | null => {
    if (!modules.has(file)) {
      const src = read(file);
      modules.set(file, src === undefined ? null : parseModule(file, src, read));
    }
    return modules.get(file)!;
  };

  const literalKeys = (mod: Module, arg: ts.Expression | undefined): string[] => {
    if (!arg) return [];
    if (ts.isStringLiteralLike(arg)) return [arg.text];
    if (ts.isIdentifier(arg) && mod.strings.has(arg.text)) return [mod.strings.get(arg.text)!];
    if (ts.isArrayLiteralExpression(arg)) return arg.elements.flatMap((e) => literalKeys(mod, e));
    return [];
  };

  const staffKeys = (mod: Module, opts: ts.Expression | undefined): string[] => {
    if (!opts || !ts.isObjectLiteralExpression(opts)) return [];
    const staff = opts.properties.find(
      (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText(mod.sf) === "staffPermissions",
    );
    return staff ? literalKeys(mod, staff.initializer) : [];
  };

  const keysOf = (mod: Module, fn: string, call: ts.CallExpression) =>
    fn === RESULT_ACCESS ? staffKeys(mod, call.arguments[2]) : literalKeys(mod, call.arguments[KEY_ARGUMENT[fn] ?? 0]);

  const helperOf = (mod: Module, name: string, followImports: boolean): { mod: Module; fn: Fn } | null => {
    const local = mod.locals.get(name);
    if (local) return { mod, fn: local };
    const target = followImports ? mod.imports.get(name) : undefined;
    const other = target ? load(target.file) : null;
    const fn = other && target ? other.locals.get(other.exports.get(target.name) ?? "") : undefined;
    return other && fn ? { mod: other, fn } : null;
  };

  const misplaced = (call: ts.Node, fn: Fn): string | undefined => {
    const write = firstWrite(call, fn);
    return write && `that runs after \`${write.getText().replace(/\s+/g, " ").slice(0, 60)}\``;
  };

  const skippable = (call: ts.Node, fn: Fn): string | undefined =>
    !onEveryPath(call, fn)
      ? "that does not run on every path through its helper"
      : returnsBefore(call, fn)
        ? "that its helper can return before"
        : undefined;

  const guardsIn = (mod: Module, fn: Fn, followImports: boolean, open = new Set<Fn>()): GuardFound[] => {
    const out: GuardFound[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
        const name = n.expression.text;
        const kind = GUARD_KIND[name];
        const helper = kind ? null : helperOf(mod, name, followImports);
        if (kind) out.push({ fn: name, keys: keysOf(mod, name, n), leaves: refusalLeaves(n, kind, fn), misplaced: misplaced(n, fn), skippable: skippable(n, fn) });
        else if (helper && !open.has(helper.fn)) {
          open.add(helper.fn);
          for (const g of guardsIn(helper.mod, helper.fn, followImports && helper.mod === mod, open)) {
            const why = g.misplaced ?? g.skippable;
            const passed = g.leaves && !why ? kindOf(g.leaves) : null;
            out.push({ ...g, leaves: passed && refusalLeaves(n, passed, fn), misplaced: why ?? misplaced(n, fn), skippable: skippable(n, fn) });
          }
          open.delete(helper.fn);
        }
      }
      ts.forEachChild(n, visit);
    };
    if (fn.body) visit(fn.body);
    return out;
  };

  return { load, guardsIn };
}

function writePaths(
  fileName: string,
  src: string,
  writeGets: ReadonlySet<string> = new Set(),
  read: Read = readDisk,
): WritePath[] {
  const reader = guardReader((file) => (file === fileName ? src : read(file)));
  const mod = reader.load(fileName)!;
  const { sf, locals } = mod;
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const isRoute = /^route\.tsx?$/.test(basename(fileName));
  const useServerFile = startsWithUseServer(sf.statements);

  const guardsOf = (fn: Fn): Guard[] =>
    reader.guardsIn(mod, fn, true).map((g) =>
      g.leaves !== null && !g.misplaced
        ? { fn: g.fn, keys: g.keys, enforced: true }
        : { fn: g.fn, keys: g.keys, enforced: false, why: g.misplaced ?? "whose answer it does not act on" },
    );

  const paths: WritePath[] = [];
  const add = (name: string, kind: WritePath["kind"], at: ts.Node, fn: Fn | undefined, unreadable?: string) =>
    paths.push({ name, kind, line: lineOf(at), guards: unreadable || !fn ? [] : guardsOf(fn), unreadable });

  const entry = (name: string): WritePath["kind"] | null =>
    isRoute && (WRITE_METHODS.has(name) || writeGets.has(name)) ? "route" : useServerFile ? "action" : null;
  const anyEntry: WritePath["kind"] | null = isRoute ? "route" : useServerFile ? "action" : null;

  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && exported(s)) {
      const name = isDefault(s) ? "default" : (s.name?.text ?? "default");
      const kind = entry(name);
      if (kind) add(name, kind, s, s);
    } else if (ts.isVariableStatement(s) && exported(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) {
          if (anyEntry) add(d.name.getText(sf), anyEntry, d, undefined, "a destructured export; write each handler in this file");
          continue;
        }
        const kind = entry(d.name.text);
        if (!kind) continue;
        let init = d.initializer;
        if (init && ts.isAsExpression(init)) init = init.expression;
        if (isFunctionLike(init)) add(d.name.text, kind, d, init);
        else add(d.name.text, kind, d, undefined, "not a function written in this file");
      }
    } else if (ts.isExportDeclaration(s) && !s.isTypeOnly && !(s.exportClause && ts.isNamedExports(s.exportClause))) {
      if (anyEntry) add("*", anyEntry, s, undefined, "export * hides its handlers; write each handler in this file");
    } else if (ts.isExportDeclaration(s) && !s.isTypeOnly && s.exportClause && ts.isNamedExports(s.exportClause)) {
      for (const spec of s.exportClause.elements) {
        if (spec.isTypeOnly) continue;
        const kind = entry(spec.name.text);
        if (!kind) continue;
        const local = (spec.propertyName ?? spec.name).text;
        if (s.moduleSpecifier || !locals.has(local)) {
          add(spec.name.text, kind, spec, undefined, "re-exported; define the handler in this file");
        } else add(spec.name.text, kind, spec, locals.get(local));
      }
    } else if (ts.isExportAssignment(s) && useServerFile) {
      if (isFunctionLike(s.expression)) add("default", "action", s, s.expression);
      else add("default", "action", s, undefined, "not a function written in this file");
    }
  }

  if (!useServerFile) {
    const visit = (n: ts.Node) => {
      if (
        (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n)) &&
        n.body &&
        ts.isBlock(n.body) &&
        startsWithUseServer(n.body.statements)
      ) {
        const named = n.name && ts.isIdentifier(n.name) ? n.name.text : null;
        const holder = ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text : null;
        add(named ?? holder ?? "(inline action)", "action", n, n);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }

  return paths;
}

const reaches = (key: string, edit: Permission) => isPermission(key) && applyRequires([key]).has(edit);

const EDIT_KEYS: ReadonlySet<Permission> = new Set(ADMIN_PERMISSIONS.flatMap((k) => editKeyOf(k) ?? []));
const reachesAnEdit = (key: string) => isPermission(key) && [...applyRequires([key])].some((k) => EDIT_KEYS.has(k));

const checksEdit = (p: WritePath, edit: Permission) =>
  !p.unreadable &&
  p.guards.some(
    (g) =>
      g.enforced && g.keys.some((k) => reaches(k, edit)) && (SINGLE_KEY_GUARDS.has(g.fn) || g.keys.every(reachesAnEdit)),
  );

const checksView = (p: WritePath, view: Permission) =>
  !p.unreadable &&
  p.guards.some((g) => g.enforced) &&
  p.guards.every((g) => g.keys.includes(view) && !g.keys.some(reachesAnEdit));

const leftOnView = (p: WritePath, view: Permission, edit: Permission) =>
  p.guards.some((g) => g.keys.includes(view)) && !checksEdit(p, edit);

function sourceFiles(dir: string): string[] {
  const full = join(process.cwd(), dir);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full).flatMap((name) => {
    if (name === "__tests__" || name === "node_modules" || name.startsWith(".")) return [];
    const child = join(dir, name);
    if (statSync(join(process.cwd(), child)).isDirectory()) return sourceFiles(child);
    return /\.tsx?$/.test(name) && !/\.(test|spec|check)\.tsx?$/.test(name) ? [join(process.cwd(), child)] : [];
  });
}

const WRITE_GETS = new Map<string, Set<string>>();
for (const row of PAGES) {
  for (const entry of row.writeGets ?? []) {
    const [file, name] = entry.split(" ");
    WRITE_GETS.set(file, new Set([...(WRITE_GETS.get(file) ?? []), name]));
  }
}
const READS = new Set(PAGES.flatMap((r) => r.reads ?? []));
const ELSEWHERE = new Set([...PAGES.flatMap((r) => [...(r.customer ?? []), ...(r.refunds ?? [])]), ...STAFF_REFUND_PATHS.map((p) => p.id)]);

type Found = WritePath & { file: string; id: string };

const scanAll = (files: string[]): Found[] =>
  files.flatMap((f) => {
    const file = relative(process.cwd(), f);
    return writePaths(file, readFileSync(f, "utf8"), WRITE_GETS.get(file)).map((p) => ({ ...p, file, id: `${file} ${p.name}` }));
  });

const scan = (files: string[]) => scanAll(files).filter((p) => !READS.has(p.id) && !ELSEWHERE.has(p.id));

const within = (file: string, path: string) => file === path || file.startsWith(`${path}/`);

type Owner = { readonly view: Permission; readonly edit: Permission; readonly label: string };

function partsOf(row: PageRow): { paths: readonly string[]; owner: Owner; optional?: true; only?: readonly string[] }[] {
  const tabs = (row.tabs ?? []).map((t) => ({
    paths: t.paths,
    optional: t.optional,
    only: t.only,
    owner: { view: t.view, edit: t.edit, label: `${row.page} › ${t.view}` },
  }));
  return row.edit ? [{ paths: row.paths, owner: { view: row.view, edit: row.edit, label: row.page } }, ...tabs] : tabs;
}

function ownerOf(row: PageRow, file: string, name?: string): Owner | null {
  let best: { length: number; owner: Owner } | null = null;
  for (const part of partsOf(row)) {
    if (part.only && !(name && part.only.includes(name))) continue;
    for (const path of part.paths) {
      if (within(file, path) && path.length > (best?.length ?? -1)) best = { length: path.length, owner: part.owner };
    }
  }
  return best?.owner ?? null;
}

const describeGuards = (p: WritePath) =>
  p.unreadable
    ? p.unreadable
    : p.guards.map((g) => `${g.fn}(${JSON.stringify(g.keys)})${g.enforced ? "" : ` ${g.why}`}`).join(", ") ||
      "no guard";

describe("every page in the table agrees with the catalog", () => {
  it.each(PAGES.map((r) => [r.page, r] as const))("%s", (_page, row) => {
    expect(editKeyOf(row.view) ?? null, `${row.page}'s Edit key in the catalog`).toBe(row.edit);
    for (const tab of row.tabs ?? []) {
      expect(applyRequires([tab.edit]).has(tab.view), `${tab.edit} requires ${tab.view}`).toBe(true);
      expect(applyRequires([tab.view]).has(row.view), `${tab.view} requires ${row.view}`).toBe(true);
    }
    for (const part of [{ paths: row.paths }, ...(row.tabs ?? [])]) {
      if ("optional" in part && part.optional) continue;
      for (const path of part.paths) expect(existsSync(join(process.cwd(), path)), `${path} exists`).toBe(true);
    }
  });
});

describe("each page's write paths check its Edit key (or its tab's)", () => {
  it.each(PAGES.map((r) => [r.page, r] as const))("%s", (_page, row) => {
    const files = [...new Set([...row.paths, ...(row.tabs ?? []).flatMap((t) => t.paths)].flatMap(sourceFiles))];
    const all = scanAll(files);
    const found = all.filter((p) => !READS.has(p.id) && !ELSEWHERE.has(p.id));
    const ids = found.map((p) => p.id);

    for (const id of [...(row.customer ?? []), ...(row.refunds ?? [])]) {
      expect(all.map((p) => p.id), `${id} is left to another check; it must exist`).toContain(id);
    }

    for (const id of row.staff ?? []) {
      const p = all.find((x) => x.id === id);
      expect(p, `${id} lets Staff in through ${RESULT_ACCESS}; it must exist`).toBeDefined();
      const staff = p!.guards.filter((g) => g.fn === RESULT_ACCESS);
      expect(staff.length, `${id} calls ${RESULT_ACCESS}`).toBeGreaterThan(0);
      const edit = ownerOf(row, p!.file, p!.name)?.edit ?? row.edit!;
      expect(
        staff.filter((g) => !checksEdit({ ...p!, guards: [g] }, edit)).map((g) => g.keys),
        `${id} lets Staff write a Result, so its staffPermissions reach ${edit}`,
      ).toEqual([]);
    }

    for (const read of row.reads ?? []) {
      const p = all.find((x) => x.id === read);
      expect(p, `${read} is listed as a read; it must exist`).toBeDefined();
      const view = ownerOf(row, p!.file, p!.name)?.view ?? row.view;
      expect(checksView(p!, view), `${read} reads, so it checks ${view} and no Edit key; checks ${describeGuards(p!)}`).toBe(
        true,
      );
    }
    expect(ids, "a pass is not an empty scan").toEqual(expect.arrayContaining([...(row.finds ?? [])]));

    if (!row.edit) {
      expect(ids, `${row.page} has nothing to change, so it has no write path`).toEqual([]);
      return;
    }

    const unreadable = found.filter((p) => p.unreadable).map((p) => `${p.file}:${p.line} ${p.name}: ${p.unreadable}`);
    expect(unreadable, "write paths the test cannot read").toEqual([]);

    const onView = found.flatMap((p) => {
      const owner = ownerOf(row, p.file, p.name)!;
      return checksEdit(p, owner.edit) ? [] : [`${p.file}:${p.line} ${p.name} needs ${owner.edit}, checks ${describeGuards(p)}`];
    });
    expect(onView, `${row.page}: these write paths are still on the View key`).toEqual([]);
  });
});

describe("no write anywhere is left on a listed View key", () => {
  const owners: Owner[] = PAGES.flatMap((row) => partsOf(row).map((p) => p.owner)).filter(
    (o, i, all) => o.view !== o.edit && all.findIndex((x) => x.view === o.view) === i,
  );
  const literal = new RegExp(`["'](${owners.map((o) => o.view).join("|")})["']`);
  const candidates = ["app", "lib", "components"].flatMap(sourceFiles).filter((f) => literal.test(readFileSync(f, "utf8")));

  it("scans the files that name the keys", () => {
    expect(candidates.length).toBeGreaterThan(0);
  });

  it.each(owners.map((o) => [o.view, o] as const))("every write that checks %s also checks its Edit key", (_view, owner) => {
    const left = scan(candidates)
      .filter((p) => leftOnView(p, owner.view, owner.edit))
      .map((p) => `${p.file}:${p.line} ${p.name}`);
    expect(left, `these writes check "${owner.view}" (see it) instead of "${owner.edit}" (change it)`).toEqual([]);
  });
});

describe("writePaths and checksEdit", () => {
  const one = (src: string, file = "app/api/shop/customers/x/route.ts", gets?: ReadonlySet<string>) => writePaths(file, src, gets);
  const ok = (src: string, file?: string) => one(src, file).map((p) => checksEdit(p, "customers-edit"));
  const acted = (call: string) => `const d = await ${call}; if (d) return d;`;

  it("fails a write handler that checks customers, passes one that checks customers-edit", () => {
    expect(ok(`export async function POST() { const d = await requireAdmin("customers"); if (d) return d; }`)).toEqual([false]);
    expect(ok(`export async function POST() { const d = await requireAdmin("customers-edit"); if (d) return d; }`)).toEqual([true]);
    expect(ok(`export async function DELETE() { const ctx = await requireAdminContext("customers-edit"); }`)).toEqual([true]);
  });

  it("passes a key whose requires reach the Edit key, fails one that does not", () => {
    expect(ok(`export async function POST() { ${acted(`requireAdmin("customer-import")`)} }`)).toEqual([true]);
    const roles = one(`export async function PATCH() { await requireAdminContext("users-roles"); }`);
    expect(roles.map((p) => checksEdit(p, "users-roles-edit"))).toEqual([false]);
    expect(roles.map((p) => checksEdit(p, "users-edit"))).toEqual([false]);
  });

  it("checks each handler on its own, not the file", () => {
    const src = `
      export async function PATCH() { ${acted(`requireAdmin("customers")`)} }
      export async function DELETE() { ${acted(`requireAdmin("customers-edit")`)} }`;
    expect(one(src).map((p) => [p.name, checksEdit(p, "customers-edit")])).toEqual([["PATCH", false], ["DELETE", true]]);
  });

  it("ignores reads, and fails a write with no guard or another page's key", () => {
    expect(one(`export async function GET() { ${acted(`requireAdmin("customers")`)} }`)).toEqual([]);
    expect(ok(`export async function PUT() { return new Response(null); }`)).toEqual([false]);
    expect(ok(`export async function POST() { ${acted(`requireAdmin("orders")`)} }`)).toEqual([false]);
  });

  it("reads a GET as a write only where the table says it writes", () => {
    const src = `export async function GET() { await requireAdminContext("users"); }`;
    expect(one(src, "app/api/x/route.ts")).toEqual([]);
    expect(one(src, "app/api/x/route.ts", new Set(["GET"])).map((p) => [p.name, checksEdit(p, "users-edit")])).toEqual([
      ["GET", false],
    ]);
  });

  it("accepts an any-of guard only when every key it lists reaches an Edit key", () => {
    expect(ok(`export async function POST() { ${acted(`requireAnyAdmin(["customers-edit", "orders"])`)} }`)).toEqual([false]);
    expect(ok(`export async function POST() { ${acted(`requireAnyAdmin(["customers-edit", "orders-edit"])`)} }`)).toEqual([true]);
    expect(ok(`export async function POST() { await assertAnyAdmin(["orders-edit", "customer-import"]); }`)).toEqual([true]);
    expect(ok(`export async function POST() { ${acted(`requireAnyAdmin(["orders-edit", "inventory-edit"])`)} }`)).toEqual([false]);
  });

  it("reads the Staff keys a Result write passes to requireResultAccess, and none when it passes none", () => {
    const staff = (opts: string) =>
      one(
        `export async function POST() { const access = await requireResultAccess(row, token${opts}); if (!access.ok) return access.response; }`,
        "app/api/results/x/route.ts",
      ).map((p) => [p.guards, checksEdit(p, "results-edit")]);
    const access = (keys: string[]) => [{ fn: "requireResultAccess", keys, enforced: true }];
    expect(staff(`, { staffPermissions: ["results-edit"] }`)).toEqual([[access(["results-edit"]), true]]);
    expect(staff(`, { draftOnly: true, staffPermissions: ["results"] }`)).toEqual([[access(["results"]), false]]);
    expect(staff(``)).toEqual([[access([]), false]]);
  });

  it("passes a read only on its View key", () => {
    const read = (guard: string) =>
      one(`"use server"; export async function getX() { await ${guard}; }`, `${ANALYTICS}/x.ts`).map((p) =>
        checksView(p, "analytics"),
      );
    expect(read(`assertAdmin("analytics")`)).toEqual([true]);
    expect(read(`assertAnyAdmin(["analytics", "orders"])`)).toEqual([true]);
    expect(read(`assertAdmin("analytics-edit")`)).toEqual([false]);
    expect(read(`assertAnyAdmin(["analytics", "orders-edit"])`)).toEqual([false]);
    expect(read(`assertAdmin("orders")`)).toEqual([false]);
    expect(one(`"use server"; export async function getX() { return 1; }`, `${ANALYTICS}/x.ts`).map((p) => checksView(p, "analytics"))).toEqual([false]);
  });

  it("follows a helper and a key constant in the same file", () => {
    expect(ok(`async function edit() { await assertAdmin("customers-edit"); }
      export async function PATCH() { await edit(); }`)).toEqual([true]);
    expect(ok(`async function see() { await assertAdmin("customers"); }
      export async function PATCH() { await see(); }`)).toEqual([false]);
    expect(ok(`const PERM = "customers-edit" as const;
      export async function POST() { ${acted(`requireAdmin(PERM)`)} }`)).toEqual([true]);
  });

  it("fails a write that calls a returning guard and ignores its answer, and passes the same write acting on it", () => {
    const write = `await supabaseAdmin().from("customers").update(patch);`;
    const patch = (use: string) => ok(`export async function PATCH() { ${use} ${write} }`);
    for (const ignored of [
      `await requireAdmin("customers-edit");`,
      `requireAdmin("customers-edit");`,
      `const denied = await requireAdmin("customers-edit");`,
      `const denied = await requireAdmin("customers-edit"); if (denied) console.warn(denied);`,
      `const denied = await requireAdmin("customers-edit"); await audit(); if (denied) return denied;`,
      `const denied = requireAdmin("customers-edit"); if (denied) return denied;`,
    ]) {
      expect(patch(ignored), ignored).toEqual([false]);
    }
    for (const acted of [
      `const denied = await requireAdmin("customers-edit"); if (denied) return denied;`,
      `const denied = await requireAdmin("customers-edit"); if (denied) throw denied;`,
      `const denied = await requireAdmin("customers-edit"); if (denied) { return denied; }`,
      `if (await requireAdmin("customers-edit")) return refused();`,
    ]) {
      expect(patch(acted), acted).toEqual([true]);
    }
  });

  it("counts an if only when it is taken on every refusal and leaves with the refusal", () => {
    const patch = (use: string) => ok(`export async function PATCH() { ${use} await write(); }`);
    for (const loose of [
      `const d = await requireAdmin("customers-edit"); if (d?.status === 401) return d;`,
      `const d = await requireAdmin("customers-edit"); if (!d) return d;`,
      `if ((await requireAdmin("customers-edit")) && !isDraft) return refused();`,
      `const d = await requireAdmin("customers-edit"); if (d && isDraft) return d;`,
      `const d = await requireAdmin("customers-edit"); if (d) return answer(d);`,
      `const d = await requireAdmin("customers-edit"); if (d) { await audit(d); return d; }`,
      `const d = await requireAdmin("customers-edit"); if (!d.ok) return d.response;`,
      `if (!(await requireAdmin("customers-edit"))) return refused();`,
    ]) {
      expect.soft(patch(loose), loose).toEqual([false]);
    }
  });

  it("reads requireResultAccess's answer the same way", () => {
    const result = (use: string) =>
      one(
        `export async function POST() { const access = await requireResultAccess(row, token, { staffPermissions: ["results-edit"] }); ${use} }`,
        "app/api/results/x/route.ts",
      ).map((p) => checksEdit(p, "results-edit"));
    expect(result(`await write();`)).toEqual([false]);
    expect(result(`if (!access.ok) return access.response; await write();`)).toEqual([true]);
    for (const loose of [
      `if (access.ok && access.mode === "owner") return ownerReply(access); await write();`,
      `if (!access.ok) return ownerReply(access); await write();`,
      `if (access) return access.response; await write();`,
      `if (!access.ok && draft) return access.response; await write();`,
    ]) {
      expect.soft(result(loose), loose).toEqual([false]);
    }
  });

  it("passes a throwing guard only when it is awaited and no catch drops its refusal", () => {
    const post = (use: string) => ok(`export async function POST() { ${use} await write(); }`);
    for (const ignored of [
      `assertAdmin("customers-edit");`,
      `void assertAdmin("customers-edit");`,
      `const p = assertAdmin("customers-edit");`,
      `await assertAdmin("customers-edit").catch(() => null);`,
      `try { await assertAdmin("customers-edit"); } catch {}`,
      `try { await requireAdminContext("customers-edit"); } catch (e) { console.error(e); }`,
    ]) {
      expect(post(ignored), ignored).toEqual([false]);
    }
    for (const acted of [
      `await assertAdmin("customers-edit");`,
      `const ctx = await requireAdminContext("customers-edit");`,
      `hasPermission(await assertAdmin("customers-edit"), "costings-edit");`,
      `try { await requireAdminContext("customers-edit"); } catch (res) { return res as Response; }`,
      `try { await assertAdmin("customers-edit"); } catch (e) { throw e; }`,
    ]) {
      expect(post(acted), acted).toEqual([true]);
    }
    expect(ok(`export async function POST() { return await assertAdmin("customers-edit"); }`)).toEqual([true]);
  });

  it("follows a guard's answer out of a helper to where the helper is called", () => {
    const returning = `async function staff() { const denied = await requireAdmin("customers-edit"); if (denied) return denied; return null; }`;
    expect(ok(`${returning} export async function POST() { await staff(); await write(); }`)).toEqual([false]);
    expect(ok(`${returning} export async function POST() { const who = await staff(); if (who) return who; await write(); }`)).toEqual([true]);
    const wrapped = `async function staff() { const denied = await requireAdmin("customers-edit"); if (denied) return { denied }; return {}; }`;
    expect(ok(`${wrapped} export async function POST() { const who = await staff(); if (who.denied) return who.denied; await write(); }`)).toEqual([true]);
    expect(ok(`${wrapped} export async function POST() { const who = await staff(); if (who.denied) return answer(who); await write(); }`)).toEqual([false]);
    expect(ok(`${wrapped} export async function POST() { const who = await staff(); if (who.ctx) return who.denied; await write(); }`)).toEqual([false]);
    const instance = (guard: string) =>
      `async function staff() { let ctx; try { ctx = await ${guard}; } catch (denied) { if (denied instanceof NextResponse) return denied; throw denied; } return ctx; }`;
    const unlink = `export async function POST() { const ctx = await staff(); if (ctx instanceof NextResponse) return ctx; await write(); }`;
    expect(ok(`${instance(`requireAdminContext("customers-edit")`)} ${unlink}`)).toEqual([true]);
    expect(ok(`${instance(`assertAdmin("customers-edit")`)} ${unlink}`)).toEqual([false]);
    const passed = `const change = () => requireAdmin("customers-edit");`;
    expect(ok(`${passed} export async function PUT() { await change(); }`)).toEqual([false]);
    expect(ok(`${passed} export async function PUT() { const d = await change(); if (d) return d; }`)).toEqual([true]);
    const throwing = `function auth() { return assertAdmin("customers-edit"); }`;
    expect(ok(`${throwing} export async function POST() { auth(); await write(); }`)).toEqual([false]);
    expect(ok(`${throwing} export async function POST() { await auth(); await write(); }`)).toEqual([true]);
    const caught = `async function guard() { try { await requireAdminContext("customers-edit"); } catch (res) { return res as Response; } return null; }`;
    expect(ok(`${caught} export async function POST() { await guard(); await write(); }`)).toEqual([false]);
    expect(ok(`${caught} export async function POST() { const d = await guard(); if (d) return d; await write(); }`)).toEqual([true]);
  });

  it("does not count a guard awaited inside a callback the write does not wait for", () => {
    expect(ok(`export async function POST() { ids.forEach(async () => { await assertAdmin("customers-edit"); }); await write(); }`)).toEqual([
      false,
    ]);
  });

  it("follows a helper imported from another file in the repo, one level deep", () => {
    const files: Record<string, string> = {
      "app/api/shop/customers/x/gate.ts": `export async function gate() { const d = await requireAdmin("customers-edit"); if (d) return d; return null; }`,
      "lib/customers/gate.ts": `import { gate } from "@/app/api/shop/customers/x/gate"; export const deeper = () => gate();`,
    };
    const route = (src: string) =>
      writePaths("app/api/shop/customers/x/route.ts", src, new Set(), (file) => files[file]).map((p) => checksEdit(p, "customers-edit"));
    expect(route(`import { gate } from "./gate"; export async function POST() { const d = await gate(); if (d) return d; }`)).toEqual([true]);
    expect(
      route(`import { gate as check } from "@/app/api/shop/customers/x/gate"; export async function POST() { const d = await check(); if (d) return d; }`),
    ).toEqual([true]);
    expect(route(`import { gate } from "./gate"; export async function POST() { await gate(); }`)).toEqual([false]);
    expect(route(`import { deeper } from "@/lib/customers/gate"; export async function POST() { const d = await deeper(); if (d) return d; }`)).toEqual([
      false,
    ]);
  });

  it("credits a helper's guard only when it runs on every path through the helper, before anything that may write", () => {
    const files: Record<string, string> = {
      "lib/customers/submit.ts": `
        export async function always(input) { const body = await input.json(); const d = await requireAdmin("customers-edit"); if (d) return d; return save(body); }
        export async function onlyIf(input) { if (input.id) { const d = await requireAdmin("customers-edit"); if (d) return d; } return save(input); }
        export async function afterReturn(input) { if (!input.id) return save(input); const d = await requireAdmin("customers-edit"); if (d) return d; return null; }
        export async function inLoop(ids) { for (const id of ids) { const d = await requireAdmin("customers-edit"); if (d) return d; } return null; }
        export async function inSwitch(input) { switch (input.kind) { case "a": { const d = await requireAdmin("customers-edit"); if (d) return d; } } return null; }
        export async function inCatch(input) { try { await load(input); } catch { await assertAdmin("customers-edit"); } }
        export async function inAnd(input) { input.id && (await assertAdmin("customers-edit")); }
        export async function inTernary(input) { input.id ? await assertAdmin("customers-edit") : await load(input); }
        export async function swallowed(input) { try { await assertAdmin("customers-edit"); } catch (e) { return null; } }
        export async function ended(input) { if (await requireAdmin("customers-edit")) return null; return null; }
        export async function late(input) { await save(input); const d = await requireAdmin("customers-edit"); if (d) return d; return null; }`,
    };
    const route = (name: string) =>
      writePaths(
        "app/api/shop/customers/x/route.ts",
        `import { ${name} } from "@/lib/customers/submit"; export async function POST(req) { const d = await ${name}(req); if (d) return d; await write(); }`,
        new Set(),
        (file) => files[file],
      ).map((p) => checksEdit(p, "customers-edit"));
    expect(route("always")).toEqual([true]);
    for (const name of ["onlyIf", "afterReturn", "inLoop", "inSwitch", "inCatch", "inAnd", "inTernary", "swallowed", "ended", "late"]) {
      expect.soft(route(name), name).toEqual([false]);
    }
    const local = `async function onlyIf(input) { if (input.id) { const d = await requireAdmin("customers-edit"); if (d) return d; } return null; }`;
    expect(ok(`${local} export async function POST(req) { const d = await onlyIf(req); if (d) return d; await write(); }`)).toEqual([false]);
  });

  it("credits a guard in the write itself only when it runs before anything that may write", () => {
    const guard = `const d = await requireAdmin("customers-edit"); if (d) return d;`;
    const patch = (body: string) => ok(`export async function PATCH(req, { params }) { ${body} }`);
    expect(patch(`${guard} await write();`)).toEqual([true]);
    for (const before of [
      `const body = await req.json();`,
      `const form = await req.formData();`,
      `const { id } = await params;`,
      `const settings = await getSiteSettings(["rma_return_address"]);`,
      `const { data } = await admin.from("rma_requests").select("resolution").eq("id", id).maybeSingle();`,
      `const caller = await loadSignedInCustomer();`,
      `const body = await req.json().catch(() => null);`,
      `await assertAdmin("customers");`,
    ]) {
      expect.soft(patch(`${before} ${guard} await write();`), before).toEqual([true]);
    }
    for (const misplaced of [
      `await write(); ${guard}`,
      `await admin.from("customers").update(patch).eq("id", id).select().single(); ${guard}`,
      `await admin.from("customers").delete().eq("id", id); ${guard}`,
      `await getStripe().refunds.create({}); ${guard}`,
      `await Promise.all([write()]); ${guard}`,
    ]) {
      expect.soft(patch(misplaced), misplaced).toEqual([false]);
    }
    expect(one(`export async function PATCH() { await write(); ${guard} }`)[0].guards).toEqual([
      { fn: "requireAdmin", keys: ["customers-edit"], enforced: false, why: "that runs after `await write()`" },
    ]);
  });

  it("reads const handlers and local re-exports, and refuses what it cannot read", () => {
    expect(ok(`export const POST = async () => { ${acted(`requireAdmin("customers")`)} };`)).toEqual([false]);
    expect(ok(`export const POST = async () => { ${acted(`requireAdmin("customers-edit")`)} };`)).toEqual([true]);
    expect(ok(`async function h() { ${acted(`requireAdmin("customers")`)} } export { h as PUT };`)).toEqual([false]);
    expect(ok(`async function h() { ${acted(`requireAdmin("customers-edit")`)} } export { h as PUT };`)).toEqual([true]);
    expect(one(`export { POST } from "./shared";`)[0].unreadable).toMatch(/re-exported/);
    expect(one(`export const DELETE = makeHandler("customers-edit");`)[0].unreadable).toMatch(/not a function/);
    expect(one(`export const { POST } = makeRoute("customers-edit");`)[0].unreadable).toMatch(/destructured/);
    expect(one(`"use server"; export const [addNote] = actions;`, `${S}/customers/actions.ts`)[0].unreadable).toMatch(/destructured/);
    expect(one(`export * from "./shared";`)[0].unreadable).toMatch(/export \*/);
    expect(one(`export * as handlers from "./shared";`)[0].unreadable).toMatch(/export \*/);
    expect(one(`"use server"; export * from "./shared";`, `${S}/customers/actions.ts`)[0].unreadable).toMatch(/export \*/);
    expect(one(`export type * from "./types"; export type { T } from "./types";`)).toEqual([]);
    expect(one(`export const { a } = x; export * from "./y";`, "lib/x.ts")).toEqual([]);
  });

  it("treats every export of a use-server file as a write, and only those", () => {
    const src = `"use server";
      async function helper() { return 1; }
      export async function addNote() { await assertAdmin("customers"); }
      export async function archiveSegment() { await assertAdmin("customers-edit"); }`;
    const paths = one(src, "app/[lang]/settings/customers/actions.ts");
    expect(paths.map((p) => [p.name, p.kind, checksEdit(p, "customers-edit")])).toEqual([
      ["addNote", "action", false],
      ["archiveSegment", "action", true],
    ]);
  });

  it("finds an inline server action in a page", () => {
    const src = `export default async function Page() {
      async function save(form: FormData) { "use server"; await assertAdmin("customers"); }
      return null;
    }`;
    const paths = one(src, "app/[lang]/settings/customers/[id]/page.tsx");
    expect(paths.map((p) => [p.name, checksEdit(p, "customers-edit")])).toEqual([["save", false]]);
  });

  it("a page's default export is not a write; a route file's non-method exports are not either", () => {
    expect(one(`export default async function Page() { await requireAdminPage("customers", "en"); }`, "app/x/page.tsx")).toEqual([]);
    expect(one(`export const runtime = "nodejs"; export async function GET() {}`)).toEqual([]);
  });

  it("reads a bearer-or-admin guard's key from its third argument", () => {
    const guard = (key: string) =>
      `const change = (req: Request) => requireBearerOrAdmin(req, "EASYSHIP_SYNC_TOKEN", "${key}");
      export async function PUT(req: Request) { const denied = await change(req); if (denied) return denied; }`;
    const shipping = (key: string) => one(guard(key), "app/api/settings/easyship/route.ts").map((p) => checksEdit(p, "shipping-couriers-edit"));
    expect(shipping("shipping-couriers")).toEqual([false]);
    expect(shipping("shipping-edit")).toEqual([false]);
    expect(shipping("shipping-couriers-edit")).toEqual([true]);
  });

  it("a tab's files answer to the tab's Edit key, the rest of the page to the page's", () => {
    const users = PAGES.find((r) => r.page === "Users & permissions")!;
    expect(ownerOf(users, "app/api/admin/roles/[id]/route.ts")?.edit).toBe("users-roles-edit");
    expect(ownerOf(users, "app/api/admin/users/route.ts")?.edit).toBe("users-edit");
    expect(ownerOf(users, `${S}/users/staff-work-actions.ts`)?.edit).toBe("users-staff-work");
    expect(ownerOf(users, `${S}/users/members-tab.tsx`)?.edit).toBe("users-edit");
    expect(ownerOf(users, "app/api/staff-orders/route.ts")).toBeNull();
  });

  it("a tab listed by its actions owns only those actions of a shared file", () => {
    const campaigns = PAGES.find((r) => r.page === "Email campaigns")!;
    expect(ownerOf(campaigns, `${CAMPAIGNS}/actions.ts`, "planCampaignWave")?.edit).toBe("campaigns-send");
    expect(ownerOf(campaigns, `${CAMPAIGNS}/actions.ts`, "completeCampaignAction")?.edit).toBe("campaigns-send");
    expect(ownerOf(campaigns, `${CAMPAIGNS}/actions.ts`, "saveCampaign")?.edit).toBe("campaigns-edit");
    expect(ownerOf(campaigns, `${CAMPAIGNS}/actions.ts`)?.edit).toBe("campaigns-edit");
    expect(ownerOf(campaigns, `${CAMPAIGNS}/funnel/arrange-actions.ts`, "planCampaignWave")?.edit).toBe("campaigns-edit");
  });
});
