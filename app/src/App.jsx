import SpendCard from './components/SpendCard.jsx'
import { useState } from 'react'

const spends = [
  { id: 1, category: 'Еда', amount: 5000, date: '2026-12-01', comment: 'Продукты' },
  { id: 2, category: 'Такси', amount: 2500, date: '2026-12-02', comment: '' },
  { id: 3, category: 'Кафе', amount: 12000, date: '2026-12-03', comment: 'Обед' },
]

// Показывает заголовок и список трат.
function App() {
  const [showSpends, setShowSpends] = useState(true)

  // Переключает видимость списка трат.
  function toggleSpends() {
    setShowSpends((previousShowSpends) => !previousShowSpends)
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-8">
      <h1 className="mb-6 text-headline font-extrabold text-primary">
        Учёт расходов на React
      </h1>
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
