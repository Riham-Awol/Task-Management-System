// CostIQ demo data for the Northwind demo organization. Everything is created
// through the real services (validation, approvals, matching, audit) and then
// labelled isDemo so it is clearly marked as sample data in the UI.

export async function seedCost({ prisma, nw, user, member, ctxOf, day, iso, O, F }) {
  const v = await import("@/lib/cost/validation");
  const spend = await import("@/server/cost/spend");
  const proc = await import("@/server/cost/procurement");
  const sav = await import("@/server/cost/savings");
  const { runDetection } = await import("@/server/cost/detection");
  const call = (schema, fn) => (ctx, input) => fn(ctx, schema.parse(input));

  const saveSupplier = call(v.supplierSchema, spend.saveSupplier);
  const saveBranch = call(v.branchSchema, spend.saveBranch);
  const saveEmployee = call(v.employeeSchema, spend.saveEmployee);
  const saveTx = call(v.transactionSchema, spend.saveTransaction);
  const saveSub = call(v.subscriptionSchema, spend.saveSubscription);
  const license = call(v.licenseSchema, spend.assignLicense);
  const saveBudget = call(v.budgetSchema, spend.saveBudget);
  const savePO = call(v.purchaseOrderSchema, proc.savePurchaseOrder);
  const decidePO = call(v.decisionSchema, proc.decidePurchaseOrder);
  const receipt = call(v.receiptSchema, proc.recordReceipt);
  const saveInv = call(v.supplierInvoiceSchema, proc.saveSupplierInvoice);
  const decideInv = call(v.decisionSchema, proc.decideSupplierInvoice);
  const paid = call(v.paidSchema, proc.markSupplierInvoicePaid);
  const saveOpp = call(v.opportunitySchema, sav.saveOpportunity);
  const move = call(v.transitionSchema, sav.transitionOpportunity);
  const verify = call(v.verificationSchema, sav.submitVerification);
  const decideVer = call(v.verificationDecisionSchema, sav.decideVerification);

  // ── People & roles ──
  for (const name of ["Sales", "Marketing", "Operations", "HR", "IT"]) await prisma.department.create({ data: { orgId: nw.id, name } });
  const depts = Object.fromEntries((await prisma.department.findMany({ where: { orgId: nw.id } })).map((d) => [d.name, d.id]));
  const cfoU = await user("Bethlehem Wondimu", "cfo@northwind.test");
  const procU = await user("Ermias Kebede", "procurement@northwind.test");
  const itU = await user("Nardos Ayele", "itadmin@northwind.test");
  const hrU = await user("Henok Tsegaye", "hr@northwind.test");
  const audU = await user("Sara Lemma", "auditor@northwind.test");
  const dmU = await user("Biruk Desta", "opsmanager@northwind.test");
  const empU = await user("Eden Mulugeta", "employee@northwind.test");
  await member(nw, cfoU, "CFO", { departmentId: depts.Finance, jobTitle: "Chief Financial Officer" });
  await member(nw, procU, "PROCUREMENT_MANAGER", { departmentId: depts.Operations, jobTitle: "Procurement Manager" });
  await member(nw, itU, "IT_ADMIN", { departmentId: depts.IT, jobTitle: "IT Administrator" });
  await member(nw, hrU, "HR_MANAGER", { departmentId: depts.HR, jobTitle: "HR Manager" });
  await member(nw, audU, "AUDITOR", { jobTitle: "Internal Auditor" });
  await member(nw, dmU, "DEPARTMENT_MANAGER", { departmentId: depts.Operations, jobTitle: "Operations Manager" });
  await member(nw, empU, "EMPLOYEE", { departmentId: depts.Sales, jobTitle: "Sales Associate" });
  const CFO = await ctxOf(cfoU, nw), P = await ctxOf(procU, nw), IT = await ctxOf(itU, nw);

  // ── Branches, suppliers, workforce register ──
  const hq = await saveBranch(O, { name: "Head Office", code: "HQ", city: "Addis Ababa", country: "Ethiopia", areaSqm: "1200" });
  const bd = await saveBranch(O, { name: "Bahir Dar", code: "BDR", city: "Bahir Dar", country: "Ethiopia", areaSqm: "400" });
  const hw = await saveBranch(O, { name: "Hawassa", code: "HWS", city: "Hawassa", country: "Ethiopia", areaSqm: "450" });
  const S = {};
  for (const [k, name, category, taxId] of [
    ["telecom", "Ethio Telecom", "UTILITIES"], ["acme", "Acme Office Supplies PLC", "PROCUREMENT", "TIN-0045123"], ["acme2", "ACME Office Supplies", "PROCUREMENT", "TIN 0045123"],
    ["print", "Addis Print House", "PROCUREMENT"], ["fuel", "Total Energies", "FUEL"], ["power", "Ethiopian Electric Utility", "UTILITIES"], ["rent", "Bole Properties", "RENT"],
    ["zoom", "Zoom Video Communications", "SOFTWARE"], ["slack", "Slack Technologies", "SOFTWARE"], ["msft", "Microsoft", "SOFTWARE"], ["canva", "Canva", "SOFTWARE"],
    ["ads", "Meta Ads", "MARKETING"], ["courier", "Swift Courier", "TRANSPORT"], ["staffing", "Overtime payroll", "OVERTIME"],
  ]) S[k] = (await saveSupplier(O, { name, category, taxId: taxId || "" })).id;
  const people = [
    ["Abebe Kassa", "abebe@northwind.test", "Sales"], ["Martha Yilma", "martha@northwind.test", "Sales"], ["Dawit Tadesse", "dawit@northwind.test", "Sales"],
    ["Hiwot Bekele", "hiwot@northwind.test", "HR"], ["Tomas Girma", "tomas@northwind.test", "Engineering"], ["Lulit Haile", "lulit@northwind.test", "Engineering"],
    ["Kaleb Assefa", "kaleb@northwind.test", "Operations"], ["Saron Tesfaye", "saron@northwind.test", "Marketing"],
  ];
  for (const [name, email, d] of people) await saveEmployee(O, { name, email, departmentId: depts[d], branchId: hq.id });
  await saveEmployee(O, { name: "Yared Alemu", email: "yared@northwind.test", departmentId: depts.Sales, status: "TERMINATED", terminatedAt: iso(day(-75)) });
  await saveEmployee(O, { name: "Mahlet Worku", email: "mahlet@northwind.test", departmentId: depts.Engineering, status: "TERMINATED", terminatedAt: iso(day(-40)) });

  // ── 12 months of ledger spend ──
  const tx = (d, description, supplier, dept, category, amount, extra = {}) => saveTx(O, { date: iso(day(d)), description, supplierId: S[supplier], departmentId: depts[dept], category, amount: String(amount), currency: "USD", ...extra });
  for (let m = 11; m >= 0; m--) {
    const d = -m * 30 - 5;
    await tx(d, "Office rent — Head Office", "rent", "Operations", "RENT", 6500, { branchId: hq.id });
    await tx(d - 1, "Internet & phone lines", "telecom", "IT", "UTILITIES", m === 0 ? 1900 : 450);
    await tx(d - 2, "Zoom Business — Sales", "zoom", "Sales", "SOFTWARE", 200);
    await tx(d - 2, "Zoom Business — HR", "zoom", "HR", "SOFTWARE", 100);
    await tx(d - 3, "Slack Pro", "slack", "Engineering", "SOFTWARE", 175);
    await tx(d - 3, "Microsoft 365 & Teams", "msft", "IT", "SOFTWARE", 300);
    if (m < 3) {
      await tx(d - 4, "Electricity — Head Office", "power", "Operations", "UTILITIES", 3600, { branchId: hq.id });
      await tx(d - 4, "Electricity — Bahir Dar", "power", "Operations", "UTILITIES", 2400, { branchId: bd.id });
      await tx(d - 4, "Electricity — Hawassa", "power", "Operations", "UTILITIES", 1400, { branchId: hw.id });
      await tx(d - 6, "Canva Pro", "canva", "Marketing", "SOFTWARE", 30 + m);
    }
    if (m < 6) {
      const recent = m < 3;
      await tx(d - 7, "Social media campaign", "ads", "Marketing", "MARKETING", recent ? 5000 : 3000);
      await tx(d - 8, "Warehouse overtime", "staffing", "Operations", "OVERTIME", recent ? 2000 : 1200);
    }
    await tx(d - 9, "Delivery services", "courier", "Operations", "TRANSPORT", m >= 6 ? 8000 : 5500);
    await tx(d - 10, "Fleet fuel", "fuel", "Operations", "FUEL", 540 + (m % 3) * 35);
  }
  await tx(-20, "Fleet fuel top-up", "fuel", "Operations", "FUEL", 620, { reference: "FUEL-7781" });
  await tx(-19, "Fleet fuel top-up", "fuel", "Operations", "FUEL", 620, { reference: "FUEL-7790" });
  await tx(-50, "Laptops for new hires", "acme", "Engineering", "EQUIPMENT", 4800, { isOneTime: true });
  await saveTx(O, { date: iso(day(-25)), description: "Team offsite — Lisbon hotel", departmentId: depts.Sales, category: "TRAVEL", amount: "1450", currency: "EUR" });

  // ── SaaS inventory ──
  const zoomSales = await saveSub(O, { name: "Zoom Business", vendor: "Zoom", supplierId: S.zoom, departmentId: depts.Sales, functionTag: "video-conferencing", billingCycle: "MONTHLY", cost: "200", currency: "USD", seatsPurchased: 10, renewalDate: iso(day(18)), autoRenew: true });
  await saveSub(O, { name: "Zoom Business", vendor: "Zoom Video", supplierId: S.zoom, departmentId: depts.HR, functionTag: "video-conferencing", billingCycle: "MONTHLY", cost: "100", currency: "USD", seatsPurchased: 5, autoRenew: true });
  await saveSub(O, { name: "Microsoft 365 Business", vendor: "Microsoft", supplierId: S.msft, departmentId: depts.IT, functionTag: "video-conferencing", billingCycle: "ANNUAL", cost: "3600", currency: "USD", seatsPurchased: 12, renewalDate: iso(day(140)) });
  const slack = await saveSub(O, { name: "Slack Pro", vendor: "Slack", supplierId: S.slack, departmentId: depts.Engineering, functionTag: "team-chat", billingCycle: "MONTHLY", cost: "175", currency: "USD", seatsPurchased: 20, renewalDate: iso(day(200)) });
  for (const e of ["abebe", "martha", "dawit", "yared"]) await license(O, { subscriptionId: zoomSales.id, email: `${e}@northwind.test` });
  const slackUsers = [["tomas", -2], ["lulit", -1], ["mahlet", -45], ["kaleb", -95], ["saron", -80], ["hiwot", -3]];
  for (const [e, d] of slackUsers) await license(O, { subscriptionId: slack.id, email: `${e}@northwind.test`, lastActiveAt: iso(day(d)) });

  // ── Budgets ──
  await saveBudget(O, { name: "Operations — current quarter", departmentId: depts.Operations, periodStart: iso(day(-60)), periodEnd: iso(day(30)), amount: "20000" });
  await saveBudget(O, { name: "Marketing campaigns", departmentId: depts.Marketing, category: "MARKETING", periodStart: iso(day(-45)), periodEnd: iso(day(45)), amount: "12000" });
  await saveBudget(O, { name: "IT software", departmentId: depts.IT, category: "SOFTWARE", periodStart: iso(day(-90)), periodEnd: iso(day(90)), amount: "3000" });

  // ── Procurement: PO → approval → receipt → invoice → three-way match ──
  const po = async (supplier, date, items) => {
    const o = await savePO(P, { supplierId: S[supplier], departmentId: depts.Operations, orderDate: iso(day(date)), currency: "USD", items });
    await proc.submitPurchaseOrder(P, o.id);
    await decidePO(CFO, { id: o.id, decision: "APPROVED", note: "Within budget" });
    return proc.getPurchaseOrder(P, o.id);
  };
  const poA = await po("acme", -200, [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "25.00" }, { description: "Toner cartridge", quantity: "6", unitPrice: "80.00" }]);
  await receipt(P, { purchaseOrderId: poA.id, receivedAt: iso(day(-195)), items: poA.items.map((i) => ({ purchaseOrderItemId: i.id, quantityReceived: String(Number(i.quantity)) })) });
  const invA = await saveInv(P, { supplierId: S.acme, purchaseOrderId: poA.id, invoiceNumber: "AC-1001", invoiceDate: iso(day(-190)), currency: "USD", items: poA.items.map((i) => ({ description: i.description, purchaseOrderItemId: i.id, quantity: String(Number(i.quantity)), unitPrice: String(i.unitPrice), taxPct: 15 })) });
  await decideInv(CFO, { id: invA.id, decision: "APPROVED" });
  await paid(F, { id: invA.id, paidAt: iso(day(-180)) });
  // The same invoice entered again later (e.g. a re-sent PDF)
  await saveInv(P, { supplierId: S.acme, invoiceNumber: "AC 1001", invoiceDate: iso(day(-186)), currency: "USD", allowDuplicate: true, items: [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "25.00", taxPct: 15 }, { description: "Toner cartridge", quantity: "6", unitPrice: "80.00", taxPct: 15 }] });

  const poB = await po("acme", -20, [{ description: "A4 Paper (box)", quantity: "40", unitPrice: "30.00" }]);
  await receipt(P, { purchaseOrderId: poB.id, receivedAt: iso(day(-15)), items: [{ purchaseOrderItemId: poB.items[0].id, quantityReceived: "32" }] });
  await saveInv(P, { supplierId: S.acme, purchaseOrderId: poB.id, invoiceNumber: "AC-1187", invoiceDate: iso(day(-12)), currency: "USD", items: [{ description: "A4 Paper (box)", purchaseOrderItemId: poB.items[0].id, quantity: "40", unitPrice: "31.50", taxPct: 15 }] });

  const poC = await po("print", -60, [{ description: "A4 Paper (box)", quantity: "20", unitPrice: "22.00" }]);
  await receipt(P, { purchaseOrderId: poC.id, receivedAt: iso(day(-55)), items: [{ purchaseOrderItemId: poC.items[0].id, quantityReceived: "20" }] });
  await savePO(P, { supplierId: S.print, departmentId: depts.Operations, orderDate: iso(day(-1)), currency: "USD", items: [{ description: "Business cards", quantity: "500", unitPrice: "0.40" }] }).then((o) => proc.submitPurchaseOrder(P, o.id));

  // ── Detection, then opportunities through the lifecycle ──
  await runDetection(nw, { actorId: O.userId });
  const findings = await prisma.costFinding.findMany({ where: { orgId: nw.id, status: "OPEN" } });
  const byType = (t) => findings.find((f) => f.type === t);
  const seats = byType("UNASSIGNED_SEATS");
  if (seats) {
    const o = await sav.convertFinding(F, { findingId: seats.id, ownerId: itU.id });
    await move(F, { id: o.id, to: "UNDER_REVIEW" });
    await move(CFO, { id: o.id, to: "APPROVED", reason: "Reduce at renewal" });
    await move(IT, { id: o.id, to: "IN_PROGRESS" });
  }
  const dup = byType("DUPLICATE_SUBSCRIPTION");
  if (dup) await sav.convertFinding(F, { findingId: dup.id, ownerId: itU.id });

  const courier = await saveOpp(F, {
    title: "Renegotiate courier contract", description: "Swift Courier monthly delivery cost after re-tendering the contract.", departmentId: depts.Operations, category: "TRANSPORT",
    targetType: "Supplier", targetId: S.courier, currentMonthlyCost: "8000", estimatedMonthlySavings: "2500", estimatedOneTimeSavings: "0", estimatedImplementationCost: "1200",
    confidence: 80, risk: "LOW", difficulty: "MEDIUM", recommendedAction: "Re-tender delivery services; sign the lower bid.", ownerId: procU.id, evidence: "Three bids received; lowest 5,500/month.",
  });
  for (const to of ["UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"]) await move(to === "APPROVED" ? CFO : F, { id: courier.id, to });
  const ver = await verify(F, { opportunityId: courier.id, method: "SPEND_COMPARISON", baselineStart: iso(day(-370)), baselineEnd: iso(day(-190)), verifyStart: iso(day(-185)), verifyEnd: iso(day(-2)), volumeFactor: 1, oneTimeSavings: "0", implementationCost: "1200", evidence: "Ledger comparison of Swift Courier payments before and after the new contract." });
  await decideVer(CFO, { id: ver.verification.id, decision: "VERIFIED", note: "Agrees with supplier statements" });

  const rejected = await saveOpp(F, { title: "Close Hawassa branch printing room", description: "Outsource all printing.", departmentId: depts.Operations, category: "PROCUREMENT", currentMonthlyCost: "900", estimatedMonthlySavings: "300", estimatedOneTimeSavings: "0", estimatedImplementationCost: "0", confidence: 30, risk: "MEDIUM", difficulty: "LOW", recommendedAction: "Outsource printing" });
  await move(F, { id: rejected.id, to: "UNDER_REVIEW" });
  await move(CFO, { id: rejected.id, to: "REJECTED", reason: "Turnaround times would hurt branch operations" });

  // ── Label everything as demo data ──
  await prisma.organization.update({ where: { id: nw.id }, data: { isDemo: true } });
  for (const m of ["branch", "supplier", "employee", "spendTransaction", "subscription", "purchaseOrder", "supplierInvoice", "costBudget", "savingsOpportunity"]) {
    await prisma[m].updateMany({ where: { orgId: nw.id }, data: { isDemo: true } });
  }
  return { users: ["cfo", "procurement", "itadmin", "hr", "auditor", "opsmanager", "employee"] };
}
