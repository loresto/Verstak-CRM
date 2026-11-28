/**
 * Шаблон группы (app): Next пересоздаёт его при каждом переходе между
 * страницами, поэтому анимация появления играет заново — без «скачка» контента.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}