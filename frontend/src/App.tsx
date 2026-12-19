import { RouterProvider } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { router } from '@/app/router'

export default function App() {
  return (
    <TooltipProvider delay={300}>
      <RouterProvider router={router} />
    </TooltipProvider>
  )
}
