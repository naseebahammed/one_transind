// The ERP sales copy has only the salesman's name, but app.salesmen is keyed by code and a name can appear on more than one row.
// Joining the table straight on the name would repeat a sale once per row, so every name-based join uses this one-row-per-name list instead (an active salesman first, then the lowest code).
export const salesmanByName = (columns: string) =>
  `(SELECT DISTINCT ON (upper(trim(name))) upper(trim(name)) AS name_key, ${columns} FROM app.salesmen ORDER BY upper(trim(name)), (upper(status) = 'ACTIVE') DESC, code)`;
