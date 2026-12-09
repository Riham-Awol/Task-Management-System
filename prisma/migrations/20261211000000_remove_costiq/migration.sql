-- CostIQ now lives in its own application (github.com/Riham-Awol/SaveUP).
-- This migration removes its tables from TaskFlow. Export any cost data you
-- still need BEFORE applying it: dropped tables cannot be recovered.

-- DropForeignKey
ALTER TABLE "ApiKey" DROP CONSTRAINT "ApiKey_orgId_fkey";

-- DropForeignKey
ALTER TABLE "AssistantMessage" DROP CONSTRAINT "AssistantMessage_orgId_fkey";

-- DropForeignKey
ALTER TABLE "AutomationRule" DROP CONSTRAINT "AutomationRule_orgId_fkey";

-- DropForeignKey
ALTER TABLE "AutomationRun" DROP CONSTRAINT "AutomationRun_ruleId_fkey";

-- DropForeignKey
ALTER TABLE "Branch" DROP CONSTRAINT "Branch_orgId_fkey";

-- DropForeignKey
ALTER TABLE "CostBudget" DROP CONSTRAINT "CostBudget_branchId_fkey";

-- DropForeignKey
ALTER TABLE "CostBudget" DROP CONSTRAINT "CostBudget_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "CostBudget" DROP CONSTRAINT "CostBudget_orgId_fkey";

-- DropForeignKey
ALTER TABLE "CostFinding" DROP CONSTRAINT "CostFinding_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT "Employee_branchId_fkey";

-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT "Employee_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT "Employee_orgId_fkey";

-- DropForeignKey
ALTER TABLE "GoodsReceipt" DROP CONSTRAINT "GoodsReceipt_purchaseOrderId_fkey";

-- DropForeignKey
ALTER TABLE "GoodsReceiptItem" DROP CONSTRAINT "GoodsReceiptItem_purchaseOrderItemId_fkey";

-- DropForeignKey
ALTER TABLE "GoodsReceiptItem" DROP CONSTRAINT "GoodsReceiptItem_receiptId_fkey";

-- DropForeignKey
ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_orgId_fkey";

-- DropForeignKey
ALTER TABLE "OpportunityEvent" DROP CONSTRAINT "OpportunityEvent_opportunityId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_orgId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_projectId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrder" DROP CONSTRAINT "PurchaseOrder_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_purchaseOrderId_fkey";

-- DropForeignKey
ALTER TABLE "SavingsOpportunity" DROP CONSTRAINT "SavingsOpportunity_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "SavingsOpportunity" DROP CONSTRAINT "SavingsOpportunity_findingId_fkey";

-- DropForeignKey
ALTER TABLE "SavingsOpportunity" DROP CONSTRAINT "SavingsOpportunity_orgId_fkey";

-- DropForeignKey
ALTER TABLE "SavingsVerification" DROP CONSTRAINT "SavingsVerification_opportunityId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_branchId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_importJobId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_orgId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_projectId_fkey";

-- DropForeignKey
ALTER TABLE "SpendTransaction" DROP CONSTRAINT "SpendTransaction_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_orgId_fkey";

-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "SubscriptionLicense" DROP CONSTRAINT "SubscriptionLicense_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "SubscriptionPrice" DROP CONSTRAINT "SubscriptionPrice_subscriptionId_fkey";

-- DropForeignKey
ALTER TABLE "Supplier" DROP CONSTRAINT "Supplier_orgId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoice" DROP CONSTRAINT "SupplierInvoice_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoice" DROP CONSTRAINT "SupplierInvoice_orgId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoice" DROP CONSTRAINT "SupplierInvoice_purchaseOrderId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoice" DROP CONSTRAINT "SupplierInvoice_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoiceItem" DROP CONSTRAINT "SupplierInvoiceItem_invoiceId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierInvoiceItem" DROP CONSTRAINT "SupplierInvoiceItem_purchaseOrderItemId_fkey";

-- DropForeignKey
ALTER TABLE "Webhook" DROP CONSTRAINT "Webhook_orgId_fkey";

-- DropForeignKey
ALTER TABLE "WebhookDelivery" DROP CONSTRAINT "WebhookDelivery_webhookId_fkey";

-- DropTable
DROP TABLE "ApiKey";

-- DropTable
DROP TABLE "AssistantMessage";

-- DropTable
DROP TABLE "AutomationRule";

-- DropTable
DROP TABLE "AutomationRun";

-- DropTable
DROP TABLE "Branch";

-- DropTable
DROP TABLE "CostBudget";

-- DropTable
DROP TABLE "CostFinding";

-- DropTable
DROP TABLE "Employee";

-- DropTable
DROP TABLE "GoodsReceipt";

-- DropTable
DROP TABLE "GoodsReceiptItem";

-- DropTable
DROP TABLE "ImportJob";

-- DropTable
DROP TABLE "OpportunityEvent";

-- DropTable
DROP TABLE "PurchaseOrder";

-- DropTable
DROP TABLE "PurchaseOrderItem";

-- DropTable
DROP TABLE "SavingsOpportunity";

-- DropTable
DROP TABLE "SavingsVerification";

-- DropTable
DROP TABLE "SpendTransaction";

-- DropTable
DROP TABLE "Subscription";

-- DropTable
DROP TABLE "SubscriptionLicense";

-- DropTable
DROP TABLE "SubscriptionPrice";

-- DropTable
DROP TABLE "Supplier";

-- DropTable
DROP TABLE "SupplierInvoice";

-- DropTable
DROP TABLE "SupplierInvoiceItem";

-- DropTable
DROP TABLE "Webhook";

-- DropTable
DROP TABLE "WebhookDelivery";

-- DropEnum
DROP TYPE "ActivitySource";

-- DropEnum
DROP TYPE "BillingCycle";

-- DropEnum
DROP TYPE "Confidence";

-- DropEnum
DROP TYPE "DataSource";

-- DropEnum
DROP TYPE "DeliveryStatus";

-- DropEnum
DROP TYPE "EmployeeStatus";

-- DropEnum
DROP TYPE "EmploymentType";

-- DropEnum
DROP TYPE "FindingStatus";

-- DropEnum
DROP TYPE "ImportStatus";

-- DropEnum
DROP TYPE "ImportType";

-- DropEnum
DROP TYPE "Level";

-- DropEnum
DROP TYPE "OpportunityStatus";

-- DropEnum
DROP TYPE "PurchaseOrderStatus";

-- DropEnum
DROP TYPE "SpendCategory";

-- DropEnum
DROP TYPE "SubscriptionStatus";

-- DropEnum
DROP TYPE "SupplierInvoiceStatus";

-- DropEnum
DROP TYPE "VerificationStatus";


-- Remove the retired permission keys from every role.
UPDATE "Role" SET "permissions" = ARRAY(SELECT p FROM unnest("permissions") AS p WHERE p NOT IN ('cost.view', 'cost.view_all', 'cost.manage', 'procurement.manage', 'procurement.approve', 'savings.manage', 'savings.approve', 'savings.verify', 'automation.manage', 'integration.manage'));
