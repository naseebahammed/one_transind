const KPI_LABELS = [
  "Sales",
  "Gross profit",
  "Other income",
  "Net profit",
  "Income from Coca Cola",
  "Net profit with Coca Cola",
  "Gross margin",
];
const BAR_HEIGHTS = [48, 66, 58, 82, 74, 90, 62, 78, 70, 84];

export function V2TradingPnlSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading Trading P&L">
      <div className="note">Loading P&amp;L…</div>

      <div className="ctl ctl-loading">
        <div className="bar-presets">
          <span className="bar-section-label">Period</span>
          <span className="preset-btn on">All</span>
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
        {["Sales — Actual vs budget", "Gross profit — Actual vs budget"].map((title) => (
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
        <h3>Monthly detail</h3>
        <div className="tw">
          <table className="v2td-skel-table">
            <thead>
              <tr>
                <th className="l">Month</th>
                <th>Sales actual</th>
                <th>Sales budget</th>
                <th>COGS actual</th>
                <th>Net profit</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3, 4].map((row) => (
                <tr key={row}>
                  <td className="l">
                    <span className="v2td-skel" style={{ height: 12, width: "55%" }} />
                  </td>
                  {[0, 1, 2, 3].map((col) => (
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
