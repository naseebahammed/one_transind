const KPI_LABELS = [
  "Net sales",
  "Gross profit",
  "Other income",
  "Operating expenses",
  "Operating net profit",
  "Net profit incl. Coca Cola",
];
const BAR_HEIGHTS = [48, 66, 58, 82, 74, 90, 62, 78, 70, 84];

export function V2TradingPnlSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading P&L">
      <div className="note">Loading P&amp;L…</div>

      <div className="ctl ctl-loading" style={{ justifyContent: "space-between" }}>
        <div className="bar-presets">
          <span className="bar-section-label">View</span>
          <span className="preset-btn on">P&amp;L Statement</span>
          <span className="preset-btn">Budget vs Actual</span>
          <span className="preset-btn">Supplier Income</span>
        </div>
        <div className="bar-presets">
          <span className="bar-section-label">Period</span>
          <span className="preset-btn on">YTD</span>
          <span className="preset-btn">Jan</span>
          <span className="preset-btn">Feb</span>
          <span className="preset-btn">Mar</span>
        </div>
      </div>

      <div className="kpis">
        {KPI_LABELS.map((label) => (
          <div className="kpi" key={label}>
            <small>{label}</small>
            <span className="v2td-skel v2td-skel-kpi-val" />
            <span className="v2td-skel v2td-skel-kpi-sub" />
          </div>
        ))}
      </div>

      <div className="grid">
        {["Monthly revenue, gross profit & net margin %", "P&L bridge"].map((title) => (
          <div className="card" key={title}>
            <h3>{title}</h3>
            <div className="ch">
              <div className="v2td-skel-bars">
                {BAR_HEIGHTS.map((h, i) => (
                  <span key={i} className="v2td-skel" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3>Income statement</h3>
        <div className="tw">
          <table className="v2td-skel-table">
            <thead>
              <tr>
                <th className="l">Line item</th>
                <th>Jan</th>
                <th>Feb</th>
                <th>Mar</th>
                <th>YTD Total</th>
                <th>% Sales</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <tr key={row}>
                  <td className="l">
                    <span className="v2td-skel" style={{ height: 12, width: "60%" }} />
                  </td>
                  {[0, 1, 2, 3, 4].map((col) => (
                    <td key={col}>
                      <span className="v2td-skel" style={{ height: 12, width: "70%", marginLeft: "auto" }} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
