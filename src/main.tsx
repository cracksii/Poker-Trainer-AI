import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { HomePage } from './pages/HomePage'
import { GamePage } from './pages/GamePage'
import { ReviewPage } from './pages/ReviewPage'
import { ReviewHandPage } from './pages/ReviewHandPage'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/game" element={<GamePage />} />
        <Route path="/review" element={<ReviewPage />} />
        <Route path="/review/:tournamentId" element={<ReviewHandPage />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
)
