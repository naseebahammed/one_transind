// Snapshot of the Transind Trading sales files, January to October 2026. Amounts in QAR.
// shortcut: hard-coded snapshot from the supplied Excel files, upgrade to a database view when the data should refresh itself.

const dashboardRaw: [string, number, number, number][] = [
  ["Sales", 235676055.93999952, 263582999.99999997, -27906944.06000045],
  ["Cost of goods sold", 168378799.9399999, 189415640.0, 21036840.06000009],
  ["Gross profit (trading)", 67297255.99999961, 74167359.99999997, -6870104.000000358],
  ["Gross margin %", 0.2855498227496337, 0.2813814244469483, 0.004168398302685394],
  ["Other income - 6105 credit notes", 8920033.790000001, 8901263.697901348, 18770.092098653316],
  ["Other income - 6108 FOC", 2161962.62, 1990406.3020986503, 171556.31790134986],
  ["Other income - other accounts", 96212.0, 0.0, 96212.0],
  ["Total other income", 11178208.41, 10891669.999999998, 286538.410000002],
  ["Sales discounts, rebates & shelf rent", 30611454.230000004, 31246088.309314024, 634634.0793140195],
  ["Gross profit after income & discounts", 47864010.179999605, 53812941.69068594, -5948931.510686338],
  ["Staff cost", 18783497.46, 19523682.305884242, 740184.8458842412],
  ["Operating cost", 25439223.549999997, 27466570.73578604, 2027347.1857860424],
  ["NET PROFIT", 3641289.169999607, 6822688.649015661, -3181399.4790160544],
];

const monthlyRaw: [string, number, number, number, number, number, number, number, number, number, number, number][] = [
  ["Jan", 26714930.32999985, 28202000.0, 19241575.830000006, 20222590.0, 7473354.499999844, 7979410.0, 0.27974448773342114, 0.2829377349124176, 1291553.1099999999, 1017770.5, 839633.5199998431],
  ["Feb", 24242569.729999997, 27942000.0, 17726034.57999993, 20121140.0, 6516535.150000066, 7820860.0, 0.26880546173848485, 0.2798962135852838, 2042264.2000000002, 1212921.5, 641568.5300000655],
  ["Mar", 23385761.849999942, 23639000.0, 16839993.390000015, 17047590.0, 6545768.459999926, 6591410.0, 0.27990400748906724, 0.27883624518803674, 746926.93, 1197192.5, -376099.59000007436],
  ["Apr", 18894210.980000068, 25789000.0, 13196695.650000036, 18507090.0, 5697515.330000032, 7281910.0, 0.3015482009823525, 0.2823649618054209, 833512.4099999999, 1086132.5, 24573.33000003174],
  ["May", 21849730.509999976, 27076000.0, 15630943.700000059, 19395880.0, 6218786.809999917, 7680120.0, 0.2846161790029292, 0.2836504653567735, 1127040.0500000003, 1025542.5, 305610.689999918],
  ["Jun", 23992826.749999903, 26989000.0, 16798045.289999958, 19259290.0, 7194781.459999945, 7729710.0, 0.29987218825726625, 0.28640223794879394, 704208.1900000001, 1024436.5, 729227.5699999453],
  ["Jul", 20898138.579999924, 23094000.0, 15133164.259999944, 16483940.0, 5764974.31999998, 6610060.0, 0.27586066088762634, 0.2862241274789989, 911674.1500000001, 934614.5, 29343.909999980126],
  ["Aug", 23776978.409999967, 24099000.0, 16930308.269999932, 17272640.0, 6846670.140000034, 6826360.0, 0.2879537518156851, 0.28326320594215526, 1016887.31, 1062612.5, 456878.50000003446],
  ["Sep", 26964925.57, 28459000.0, 19412553.04000001, 20349190.0, 7552372.52999999, 8109810.0, 0.28008134160779696, 0.2849646860395657, 1327127.33, 1167267.5, 464926.36999998847],
  ["Oct", 24955983.229999892, 28294000.0, 17469485.930000022, 20256290.0, 7486497.29999987, 8037710.0, 0.2999880722391358, 0.28407824980561247, 1177014.73, 1163179.5, 525626.3399998699],
];

const supplierRaw: [string, number, number, number, number, number][] = [
  ["KDD", 2546080.5599999996, 1562043.8399999996, 4108124.3999999994, 3358010.0, 750114.3999999994],
  ["NABIL", 3105370.23, 2730.4900000000002, 3108100.72, 3358500.0, -250399.2799999998],
  ["LAYS USA", 659299.58, 45340.880000000005, 704640.46, 80000.0, 624640.46],
  ["AL YAQEEN", 666895.71, 0.0, 666895.71, 508000.0, 158895.70999999996],
  ["PET FOOD", 661192.5499999999, 5395.389999999999, 666587.94, 600000.0, 66587.93999999994],
  ["ALWALIMAH", 638150.53, 0.0, 638150.53, 384250.0, 253900.53000000003],
  ["AL MADINA", 0.0, 412001.68000000017, 412001.68000000017, 250000.0, 162001.68000000017],
  ["AL BATAL", 294474.99, 390.67, 294865.66, 388800.0, -93934.34000000003],
  ["MEPTICO", 109500.0, 82497.73999999999, 191997.74, 159500.0, 32497.73999999999],
  ["LUNA", 69843.50999999998, 0.0, 69843.50999999998, 136850.00000000003, -67006.49000000005],
  ["NABATI", 59281.350000000006, 0.0, 59281.350000000006, 349200.0, -289918.65],
  ["ARTEMIOS", 0.0, 45316.62999999999, 45316.62999999999, 150000.0, -104683.37000000001],
  ["TURKISH COFFEE", 36600.0, 0.0, 36600.0, 0.0, 36600.0],
  ["BARAKAT", 30003.0, 0.0, 30003.0, 0.0, 30003.0],
  ["LACNOR", 25250.0, 3434.800000000003, 28684.800000000003, 188760.0, -160075.2],
  ["ULKER", 12504.78, 0.0, 12504.78, 49800.0, -37295.22],
  ["ALBADIA", 0.0, 2810.5, 2810.5, 600000.0, -597189.5],
  ["BASKIN ROBBINS", 0.0, 0.0, 0.0, 200000.0, -200000.0],
  ["KIF AL MUSSAFAR", 0.0, 0.0, 0.0, 70000.0, -70000.0],
  ["MUM", 0.0, 0.0, 0.0, 60000.0, -60000.0],
];

// Per month: account 6105 credit notes, account 6108 FOC.
const supplierIncomeByMonth: [number, number][] = [
  [819552.6599999999, 472000.45], [1934743.6, 107520.6], [705159.1900000001, 41767.740000000005], [482808.80999999994, 350703.60000000003], [1048838.1800000002, 78201.87000000001],
  [625835.93, 78372.26000000001], [374003.32, 537670.8300000001], [825031.75, 192175.56], [1119563.05, 171392.28], [984497.3, 132157.43],
];

// Net income from Coca Cola, Jan-Oct 2026 (P&L workbook row 217, below the account lines, no budget).
const cocaColaIncome = [27425.360000000044, -2954.359999999986, 173338.38, -25765.099999999977, 141432.82, 97174.18, 71609.58999999997, 56757.09999999998, 73620.51000000001, 62536.40000000002];

// Sales by channel, one list of ten months each.
const salesByChannel = {
  cash: [5618117.339999964, 5009116.28999997, 5548623.609999959, 5454049.850000006, 6205890.319999943, 6532063.829999952, 5829194.299999939, 5786558.419999994, 6151543.929999979, 5966135.509999938],
  credit: [21096812.989999887, 19233453.440000027, 17837138.239999983, 13440161.13000006, 15643840.190000033, 17460762.919999953, 15333242.249999981, 18519161.989999972, 21475594.64000002, 19471784.209999956],
  card: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -264297.969999999, -528742.0, -662213.0, -481936.49],
};

export const tradingFindings: { title: string; text: string }[] = [
  ["P&L check rows 214-215", "The profit cross-check (GETPIVOTDATA from an external file) returns #REF! for Jan-Oct, so the P&L is not being verified against the ledger pivot. Re-link and refresh it."],
  ["P&L cell AW226", "Budget \"net profit after auditor entries\" is =AW214+AW100+AW64, which adds a vehicle legal expense and salary to the check figure. It shows -387,261 although budget net profit is 6,822,689."],
  ["P&L cell AT226", "Actual after-auditor figure adds a COCA COLA line (below the P&L, no account code) to net profit. Confirm it belongs."],
  ["Budget: account 7940", "Round-off difference is budgeted as positive 1,082,100 against actual of -236. It lifts budget profit; confirm what it represents."],
  ["Budget: account 7210", "Rent budget formula deducts a typed-in 2,000,000 (200,000 x 10)."],
  ["Budget: account 7810", "Gift voucher discount is budgeted as a positive 457,110 inside discounts; actual is nil. Confirm the sign."],
  ["Accounts 6030 / 6542", "Negative sales on 6030 are exactly offset by positive COGS on 6542 (Jul-Oct). Gross profit is unaffected but sales and COGS are both reduced."],
  ["Budget split 6105 / 6108", "Total other income budget agrees, but P&L FOC budget (1,990,406) differs from budget-file lines labelled FOC (2,597,510)."],
  ["6105 vs tracker", "P&L 6105 exceeds the supplier tracker by small amounts in Jan, Feb, Jun, Sep and Oct. Find the missing entries."],
].map(([title, text]) => ({ title, text }));

export type TradingMonth = {
  month: string; sales: number; salesBudget: number; costOfGoods: number; costOfGoodsBudget: number;
  grossProfit: number; grossProfitBudget: number; margin: number; marginBudget: number;
  otherIncome: number; otherIncomeBudget: number; netProfit: number;
  cash: number; credit: number; card: number; creditNotes: number; freeOfCharge: number; cocaCola: number;
};

export const tradingMonths: TradingMonth[] = monthlyRaw.map((r, i) => ({
  month: r[0], sales: r[1], salesBudget: r[2], costOfGoods: r[3], costOfGoodsBudget: r[4],
  grossProfit: r[5], grossProfitBudget: r[6], margin: r[7], marginBudget: r[8],
  otherIncome: r[9], otherIncomeBudget: r[10], netProfit: r[11],
  cash: salesByChannel.cash[i], credit: salesByChannel.credit[i], card: salesByChannel.card[i],
  creditNotes: supplierIncomeByMonth[i][0], freeOfCharge: supplierIncomeByMonth[i][1],
  cocaCola: cocaColaIncome[i],
}));

export const tradingPnl = dashboardRaw.map(([label, actual, budget, variance]) => ({ label, actual, budget, variance }));

export const tradingSuppliers = supplierRaw.map(([brand, creditNotes, freeOfCharge, total, budget, difference]) => ({ brand, creditNotes, freeOfCharge, total, budget, difference }));

// The parts of the Excel snapshot that the database does not have: monthly budgets for cost of goods, gross profit and other income (Jan-Oct only) and the Coca Cola income row.
export const tradingSnapshot = {
  budget: monthlyRaw.map((r) => ({ costOfGoods: r[4], grossProfit: r[6], otherIncome: r[10] })),
  cocaCola: cocaColaIncome,
};
