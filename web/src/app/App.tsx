import { BrowserRouter } from 'react-router-dom'
import { QueryProvider } from './providers/QueryProvider'
import { AppRoutes } from './routes'

export function App() {
  return (
    // Sem transições, sessão e rota mudam no mesmo render. Com elas, a troca de senha
    // renderizaria a rota protegida já sem sessão antes de chegar ao login.
    <BrowserRouter useTransitions={false}>
      <QueryProvider>
        <AppRoutes />
      </QueryProvider>
    </BrowserRouter>
  )
}
