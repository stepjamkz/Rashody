const amountFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const dateFormatter = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeZone: 'UTC' })

// Показывает категорию, сумму, дату и непустой комментарий траты.
export default function SpendCard({ category, amount, date, comment, onDelete }) {
  const trimmedComment = comment?.trim()
  const formattedAmount = Number.isFinite(amount) ? amountFormatter.format(amount) : ''
  const expenseDate = new Date(date)

  return (
    <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 shadow-level-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="wrap-anywhere text-title font-bold">{category}</h2>
        {formattedAmount && (
          <p className="text-title font-bold whitespace-nowrap text-primary tabular-nums">
            {formattedAmount} ₸
          </p>
        )}
      </div>
      <time className="mt-2 block text-label text-on-surface-variant" dateTime={date}>
        {dateFormatter.format(expenseDate)}
      </time>
      {trimmedComment && <p className="mt-2 wrap-anywhere text-body">{trimmedComment}</p>}
      <button
        type="button"
        className="mt-2 min-h-11 cursor-pointer rounded-lg border border-outline-variant px-4 text-body font-semibold text-primary"
        onClick={onDelete}
      >
        Удалить
      </button>
    </article>
  )
}
