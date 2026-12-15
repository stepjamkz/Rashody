import SpendCard from './components/SpendCard.jsx'

const spends = [
  { id: 1, category: 'Еда', amount: 5000, date: '2026-12-01', comment: 'Продукты' },
  { id: 2, category: 'Такси', amount: 2500, date: '2026-12-02', comment: '' },
  { id: 3, category: 'Кафе', amount: 12000, date: '2026-12-03', comment: 'Обед' },
]

// Показывает заголовок и список трат.
function App() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-8">
      <h1 className="mb-6 text-headline font-extrabold text-primary">
        Учёт расходов на React
      </h1>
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
    </main>
  )
}

export default App
