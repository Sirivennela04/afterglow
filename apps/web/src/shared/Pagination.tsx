import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { EventPage } from '../api/types';

export function Pagination({
  value,
  onPage,
}: {
  value: EventPage['pagination'];
  onPage: (page: number) => void;
}) {
  if (value.totalPages <= 1 && value.page === 1) return null;
  return (
    <nav className="pagination" aria-label="Event pages">
      <button
        className="button secondary"
        onClick={() => onPage(value.page - 1)}
        disabled={value.page <= 1}
      >
        <ChevronLeft size={17} /> Previous
      </button>
      <span>
        Page {value.page} of {Math.max(1, value.totalPages)}
      </span>
      <button
        className="button secondary"
        onClick={() => onPage(value.page + 1)}
        disabled={value.page >= value.totalPages}
      >
        Next <ChevronRight size={17} />
      </button>
    </nav>
  );
}
