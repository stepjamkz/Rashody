import SpendCard from './components/SpendCard.jsx'
import { useState } from 'react'
import SpendForm from './components/SpendForm.jsx'

const initialSpends = [
  { id: 1, category: 'Еда', amount: 5000, date: '2026-12-01', comment: 'Продукты' },
  { id: 2, category: 'Такси', amount: 2500, date: '2026-12-02', comment: '' },
  { id: 3, category: 'Кафе', amount: 12000, date: '2026-12-03', comment: 'Обед' },
]

// Показывает заголовок и список трат.
function App() {
  const [showSpends, setShowSpends] = useState(true)
  const [spends, setSpends] = useState(initialSpends)
  const total = spends.reduce((sum, spend) => sum + spend.amount, 0)

  // Добавляет трату с сегодняшней датой по местному времени.
  function addSpend(spend) {
    const today = new Date()
    const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-')
    setSpends((previous) => [...previous, { ...spend, id: (previous.at(-1)?.id ?? 0) + 1, date }])
    setShowSpends(true)
  }

  // Удаляет трату по её идентификатору.
  function deleteSpend(id) {
    setSpends((previous) => previous.filter((spend) => spend.id !== id))
  }

  // Переключает видимость списка трат.
  function toggleSpends() {
    setShowSpends((previousShowSpends) => !previousShowSpends)
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-8">
      <h1 className="mb-6 text-headline font-extrabold text-primary">
        Учёт расходов на React
      </h1>
      <SpendForm onAdd={addSpend} />
      <p className="mb-4 text-title font-bold text-primary tabular-nums" aria-live="polite">
        Итого: {total.toLocaleString('ru-RU')} ₸
      </p>
      <button
        type="button"
        className="mb-4 min-h-11 cursor-pointer rounded-lg border border-outline-variant bg-surface-container-lowest px-4 text-body font-semibold text-primary"
        aria-expanded={showSpends}
        aria-controls="spend-list"
        onClick={toggleSpends}
      >
        {showSpends ? 'Скрыть траты' : 'Показать траты'}
      </button>
      <div id="spend-list" hidden={!showSpends}>
        <ul className="grid list-none gap-4">
          {spends.map((spend) => (
            <li key={spend.id}>
              <SpendCard
                onDelete={() => deleteSpend(spend.id)}
                category={spend.category}
                amount={spend.amount}
                date={spend.date}
                comment={spend.comment}
              />
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}

export default App
