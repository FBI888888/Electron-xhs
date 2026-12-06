import { ChevronLeft, ChevronRight } from 'lucide-react'

interface TablePagerProps {
  total: number
  filteredTotal?: number
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

export const TablePager = ({
  total,
  filteredTotal,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange
}: TablePagerProps) => {
  const effectiveTotal = filteredTotal ?? total
  if (total === 0) return null
  const pageCount = Math.max(1, Math.ceil(effectiveTotal / pageSize))
  const safePage = Math.min(Math.max(1, page), pageCount)

  return (
    <div className="table-pager">
      <span className="table-pager__info">
        {filteredTotal !== undefined && filteredTotal !== total
          ? `筛选 ${filteredTotal} / 共 ${total} 条`
          : `共 ${total} 条`}
      </span>
      <div className="table-pager__controls">
        {onPageSizeChange && (
          <select
            className="table-pager__size"
            value={pageSize}
            onChange={(event) => {
              onPageSizeChange(Number(event.target.value))
              onPageChange(1)
            }}
          >
            <option value={50}>50 条/页</option>
            <option value={100}>100 条/页</option>
            <option value={200}>200 条/页</option>
          </select>
        )}
        {pageCount > 1 && (
          <>
            <button
              type="button"
              className="pager-btn"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              aria-label="上一页"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="table-pager__page">
              {safePage} / {pageCount}
            </span>
            <button
              type="button"
              className="pager-btn"
              disabled={safePage >= pageCount}
              onClick={() => onPageChange(safePage + 1)}
              aria-label="下一页"
            >
              <ChevronRight size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
