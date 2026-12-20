import type { ComponentType } from 'react'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import Landing from './pages/Landing'
import DashboardLayout from './layouts/DashboardLayout'
import Overview from './pages/Overview'
import Analysis from './pages/Analysis'
import Matches from './pages/Matches'
import Teams from './pages/Teams'
import TeamPage from './pages/TeamPage'
import VarRoom from './pages/VarRoom'
import FanJury from './pages/FanJury'
import AskKipenga from './pages/AskKipenga'
import Referees from './pages/Referees'

function SearchKeyedPage({ page: Page }: { page: ComponentType }) {
  const location = useLocation()
  return <Page key={location.search} />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<DashboardLayout />}>
          <Route index element={<Overview />} />
          <Route path="matches" element={<SearchKeyedPage page={Matches} />} />
          <Route path="analysis" element={<Analysis />} />
          <Route path="teams" element={<Teams />} />
          <Route path="teams/:id" element={<TeamPage />} />
          <Route path="var-room" element={<SearchKeyedPage page={VarRoom} />} />
          <Route path="referees" element={<SearchKeyedPage page={Referees} />} />
          <Route path="fan-jury" element={<FanJury />} />
          <Route path="ask" element={<AskKipenga />} />
                    
        </Route>
      </Routes>
    </BrowserRouter>
  )
}