import { useState } from 'react'

const inputClass = 'mt-2 block min-h-11 w-full rounded-lg border border-outline-variant px-4 text-body'

// Показывает поля новой траты и подсказки под ними.
export default function SpendForm({ onAdd }) {
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')
  const [comment, setComment] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const value = Number(amount)
  const invalidCategory = category.trim() === ''
  const invalidAmount = Number.isNaN(value) || !Number.isSafeInteger(value) || value <= 0

  // Проверяет поля и передаёт трату в App.
  function handleSubmit(e) {
    e.preventDefault()
    if (invalidCategory || invalidAmount) {
      setSubmitted(true)
      const fields = e.currentTarget.elements
      fields.namedItem(invalidCategory ? 'category' : 'amount').focus()
      return
    }
    onAdd({ category: category.trim(), amount: value, comment: comment.trim() })
    setCategory('')
    setAmount('')
    setComment('')
    setSubmitted(false)
  }

  return (
    <form noValidate onSubmit={handleSubmit}
      className="mb-6 grid gap-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-4 text-body shadow-level-1">
      <h2 className="text-title font-bold">Добавить трату</h2>
      <label>
        Категория
        <input name="category" className={inputClass} value={category}
          onChange={(e) => setCategory(e.target.value)} required />
        {submitted && invalidCategory && (
          <span role="alert" className="mt-2 block text-primary">Укажите категорию</span>
        )}
      </label>
      <label>
        Сумма, ₸
        <input name="amount" type="number" min="1" step="1" inputMode="numeric"
          className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} required />
        {submitted && invalidAmount && (
          <span role="alert" className="mt-2 block text-primary">Введите целую сумму больше нуля</span>
        )}
      </label>
      <label>
        Комментарий (необязательно)
        <input className={inputClass} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <button type="submit" className="min-h-11 cursor-pointer rounded-lg bg-primary px-4 font-semibold text-surface-container-lowest">
        Добавить трату
      </button>
    </form>
  )
}
