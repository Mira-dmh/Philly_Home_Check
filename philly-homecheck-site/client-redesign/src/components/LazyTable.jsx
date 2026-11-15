import { useEffect, useState } from 'react';
import { CircularProgress, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TablePagination, TableRow } from '@mui/material';

// This component provides a paginated MUI table that fetches data only from the specified page.
// This optimization is known as lazy loading (same component as HW4). route may already contain
// a query string (e.g. search filters), so page and page_size are appended with ? or &.
export default function LazyTable({ route, columns, defaultPageSize, rowsPerPageOptions }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);

  const [page, setPage] = useState(1); // 1 indexed
  const [pageSize, setPageSize] = useState(defaultPageSize ?? 10);

  // go back to the first page when the route (i.e. the search) changes
  useEffect(() => {
    setPage(1);
  }, [route]);

  useEffect(() => {
    const separator = route.includes('?') ? '&' : '?';
    setLoading(true);
    fetch(`${route}${separator}page=${page}&page_size=${pageSize}`)
      .then(res => res.json())
      .then(resJson => setData(Array.isArray(resJson) ? resJson : []))
      .catch(err => {
        console.error(err);
        setData([]);
      })
      .finally(() => setLoading(false));
  }, [route, page, pageSize]);

  const handleChangePage = (e, newPage) => {
    // Can always go to previous page (TablePagination prevents negative pages)
    // but only fetch next page if we haven't reached the end (currently have full page of data)
    if (newPage < page || data.length === pageSize) {
      // Note that we set newPage + 1 since we store as 1 indexed but the default pagination gives newPage as 0 indexed
      setPage(newPage + 1);
    }
  }

  const handleChangePageSize = (e) => {
    setPageSize(Number(e.target.value));
    setPage(1);
  }

  const defaultRenderCell = (col, row) => {
    return <div>{row[col.field] ?? '—'}</div>;
  }

  return (
    <TableContainer className='data-table'>
      {loading && <div className='demo-note'><CircularProgress size={18} /> Querying the database…</div>}
      <Table size='small'>
        <TableHead>
          <TableRow>
            {columns.map(col => <TableCell key={col.headerName}>{col.headerName}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {data.map((row, idx) =>
            <TableRow key={idx} hover>
              {columns.map(col => (
                <TableCell key={col.headerName}>
                  {/* render the cell using a custom renderCell function if defined, or defaultRenderCell otherwise */}
                  {col.renderCell ? col.renderCell(row) : defaultRenderCell(col, row)}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TablePagination
              rowsPerPageOptions={rowsPerPageOptions ?? [5, 10, 25]}
              count={-1}
              rowsPerPage={pageSize}
              page={page - 1}
              onPageChange={handleChangePage}
              onRowsPerPageChange={handleChangePageSize}
            />
          </TableRow>
        </TableFooter>
      </Table>
    </TableContainer>
  )
}
