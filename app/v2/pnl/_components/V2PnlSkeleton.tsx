const KPI_LABELS = ["Revenue", "Total cost", "Net profit / loss", "Net profit margin", "Peak net month"];
const BAR_HEIGHTS = [42, 64, 55, 76, 68, 86, 72, 90, 60, 78, 66, 52];

export function V2PnlSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading Monthly P&L">
      <div className="note">Loading Monthly P&amp;L…</div>

      <div className="ctl ctl-loading">
        <div className="bar-presets">
          <span className="bar-section-label">View</span>
          <span className="preset-btn on">Executive P&amp;L</span>
          <span className="preset-btn">By account</span>
          <span className="preset-btn">By company</span>
        </div>
        <label>
          Company
          <select disabled value="">
            <option value="">All companies</option>
          </select>
        </label>
        <label>
          Year
          <select disabled value="">
            <option value="">Loading…</option>
          </select>
        </label>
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
        <div className="card">
          <h3>Monthly revenue, cost &amp; net margin</h3>
          <div className="ch">
            <div className="v2td-skel-bars">
              {BAR_HEIGHTS.map((h, i) => (
                <span key={i} className="v2td-skel" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
        <div className="card">
          <h3>P&amp;L bridge — Revenue, top cost groups &amp; net</h3>
          <div className="ch">
            <div className="v2td-skel-bars">
              {BAR_HEIGHTS.slice(0, 7).map((h, i) => (
                <span key={i} className="v2td-skel" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3>Monthly P&amp;L summary</h3>
        <div className="tw">
          <table className="v2td-skel-table">
            <thead>
              <tr>
                <th className="l">Line item</th>
                <th>Jan</th>
                <th>Feb</th>
                <th>Mar</th>
                <th>Apr</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3].map((row) => (
                <tr key={row}>
                  <td className="l">
                    <span className="v2td-skel" style={{ height: 12, width: "65%" }} />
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
