import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Landing from './pages/Landing'
import DashboardLayout from './layouts/DashboardLayout'
import Overview from './pages/Overview'
import Analysis from './pages/Analysis'
import Matches from './pages/Matches'
import Teams from './pages/Teams'
import TeamPage from './pages/TeamPage'
import VarRoom from './pages/VarRoom'
import FanJury from './pages/FanJury'
import { AskKipenga } from './pages/SoonPages'
import Referees from './pages/Referees'


export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/app" element={<DashboardLayout />}>
          <Route index element={<Overview />} />
          <Route path="matches" element={<Matches />} />
          <Route path="analysis" element={<Analysis />} />
          <Route path="teams" element={<Teams />} />
          <Route path="teams/:id" element={<TeamPage />} />
          <Route path="var-room" element={<VarRoom />} />
          <Route path="referees" element={<Referees />} />
          <Route path="fan-jury" element={<FanJury />} />
          <Route path="ask" element={<AskKipenga />} />
                    
        </Route>
      </Routes>
    </BrowserRouter>
  )
}