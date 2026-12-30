-- Query-pattern indexes from the root-cause audit.
-- CollectionTask: agent task list/dashboard filter by org + assignee +
-- status ordered by dueDate; verification settles by loan + status;
-- candidate views count by candidate + status.
CREATE INDEX "CollectionTask_organizationId_assignedToId_status_dueDate_idx" ON "CollectionTask"("organizationId", "assignedToId", "status", "dueDate");
CREATE INDEX "CollectionTask_loanId_status_idx" ON "CollectionTask"("loanId", "status");
CREATE INDEX "CollectionTask_candidateId_status_idx" ON "CollectionTask"("candidateId", "status");

-- Ptp: agent lists/counts filter by agent + status (+ promiseDate);
-- reminder suppression reads by loan + status; owner list reads by
-- status ordered by promiseDate. agentId previously had no index.
CREATE INDEX "Ptp_agentId_status_promiseDate_idx" ON "Ptp"("agentId", "status", "promiseDate");
CREATE INDEX "Ptp_loanId_status_idx" ON "Ptp"("loanId", "status");
CREATE INDEX "Ptp_status_promiseDate_idx" ON "Ptp"("status", "promiseDate");

-- FinancialCorrection previously had no indexes at all: list reads join
-- through loan ordered by createdAt; approval and audit paths look up
-- by payment, requester, and status.
CREATE INDEX "FinancialCorrection_loanId_createdAt_idx" ON "FinancialCorrection"("loanId", "createdAt");
CREATE INDEX "FinancialCorrection_paymentId_idx" ON "FinancialCorrection"("paymentId");
CREATE INDEX "FinancialCorrection_requestedById_createdAt_idx" ON "FinancialCorrection"("requestedById", "createdAt");
CREATE INDEX "FinancialCorrection_status_createdAt_idx" ON "FinancialCorrection"("status", "createdAt");
