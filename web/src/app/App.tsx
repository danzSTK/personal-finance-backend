import { BrowserRouter } from 'react-router-dom'
import { QueryProvider } from './providers/QueryProvider'
import { AppRoutes } from './routes'

export function App() {
  return (
    // Navegação síncrona: login, logout e troca de senha alteram a sessão e navegam
    // juntos; em transição, a rota antiga renderizaria com a sessão nova.
    <BrowserRouter useTransitions={false}>
      <QueryProvider>
        <AppRoutes />
      </QueryProvider>
    </BrowserRouter>
  )
}
