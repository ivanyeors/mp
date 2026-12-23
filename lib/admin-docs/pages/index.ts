import type { PageGuide } from "../types";
import { ANALYTICS_PAGE_GUIDE } from "./analytics";
import { API_CONFIGS_PAGE_GUIDE } from "./api-configs";
import { APPOINTMENTS_PAGE_GUIDE } from "./appointments";
import { AUDIT_LOG_PAGE_GUIDE } from "./audit-log";
import { BLOGS_PAGE_GUIDE } from "./blogs";
import { CAMPAIGNS_PAGE_GUIDE } from "./campaigns";
import { CAMPAIGNS_FUNNEL_PAGE_GUIDE } from "./campaigns-funnel";
import { COMPANY_AGENTS_PAGE_GUIDE } from "./company-agents";
import { COMPANY_ASSETS_PAGE_GUIDE } from "./company-assets";
import { COSTINGS_PAGE_GUIDE } from "./costings";
import { COSTINGS_SERVICES_PAGE_GUIDE } from "./costings-services";
import { CUSTOMERS_PAGE_GUIDE } from "./customers";
import { DISCOUNTS_PAGE_GUIDE } from "./discounts";
import { EMAIL_TEMPLATES_PAGE_GUIDE } from "./email-templates";
import { FAQ_PAGE_GUIDE } from "./faq";
import { FORMS_PAGE_GUIDE } from "./forms";
import { GENERAL_PAGE_GUIDE } from "./general";
import { INVENTORY_PAGE_GUIDE } from "./inventory";
import { INVENTORY_CONFIGURE_PAGE_GUIDE } from "./inventory-configure";
import { MEDIA_PAGE_GUIDE } from "./media";
import { ORDERS_PAGE_GUIDE } from "./orders";
import { PAGE_BUILDER_PAGE_GUIDE } from "./page-builder";
import { PARTNER_APPLICATIONS_PAGE_GUIDE } from "./partner-applications";
import { PARTNER_COMMISSIONS_PAGE_GUIDE } from "./partner-commissions";
import { PARTNERS_PAGE_GUIDE } from "./partners";
import { PRODUCT_BUILDER_RULES_ENGINE_PAGE_GUIDE } from "./product-builder-rules-engine";
import { PRODUCTS_PAGE_GUIDE } from "./products";
import { RESULTS_PAGE_GUIDE } from "./results";
import { RMA_PAGE_GUIDE } from "./rma";
import { SHIPPING_PAGE_GUIDE } from "./shipping";
import { USERS_PAGE_GUIDE } from "./users";

export const PAGE_GUIDES: readonly PageGuide[] = [
  GENERAL_PAGE_GUIDE,
  API_CONFIGS_PAGE_GUIDE,
  APPOINTMENTS_PAGE_GUIDE,
  USERS_PAGE_GUIDE,
  CUSTOMERS_PAGE_GUIDE,
  RESULTS_PAGE_GUIDE,
  ORDERS_PAGE_GUIDE,
  RMA_PAGE_GUIDE,
  CAMPAIGNS_PAGE_GUIDE,
  CAMPAIGNS_FUNNEL_PAGE_GUIDE,
  EMAIL_TEMPLATES_PAGE_GUIDE,
  INVENTORY_PAGE_GUIDE,
  COSTINGS_PAGE_GUIDE,
  COSTINGS_SERVICES_PAGE_GUIDE,
  PRODUCTS_PAGE_GUIDE,
  INVENTORY_CONFIGURE_PAGE_GUIDE,
  PRODUCT_BUILDER_RULES_ENGINE_PAGE_GUIDE,
  DISCOUNTS_PAGE_GUIDE,
  SHIPPING_PAGE_GUIDE,
  PAGE_BUILDER_PAGE_GUIDE,
  PARTNERS_PAGE_GUIDE,
  PARTNER_APPLICATIONS_PAGE_GUIDE,
  PARTNER_COMMISSIONS_PAGE_GUIDE,
  BLOGS_PAGE_GUIDE,
  FAQ_PAGE_GUIDE,
  FORMS_PAGE_GUIDE,
  MEDIA_PAGE_GUIDE,
  ANALYTICS_PAGE_GUIDE,
  AUDIT_LOG_PAGE_GUIDE,
  COMPANY_AGENTS_PAGE_GUIDE,
  COMPANY_ASSETS_PAGE_GUIDE,
];
