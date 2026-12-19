import { MotionConfig } from 'framer-motion';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { DevSolverPage } from './pages/DevSolverPage';
import { HomePage } from './pages/HomePage';
import {
  ExercisePage,
  GlossaryPage,
  LearnPage,
  LessonPage,
  QuickGuidePage,
  SystemPage,
} from './pages/LearnPages';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlayPage } from './pages/PlayPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { ContestBoardPage } from './contest/ContestBoardPage';
import { AnswerBoardPage, AnswersPage } from './contest/AnswersPage';
import { ContestPage } from './contest/ContestPage';
import { LeaderboardPage } from './contest/LeaderboardPage';
import { ProfilePage } from './contest/ProfilePage';

// Hash routing (#/...) so dist/ can be served as static files from anywhere (SPEC §2).
const router = createHashRouter([
  { path: '/', element: <HomePage /> },
  { path: '/play/:code/:contract', element: <PlayPage /> },
  { path: '/settings', element: <SettingsPage /> },
  { path: '/stats', element: <StatsPage /> },
  { path: '/contest', element: <ContestPage /> },
  { path: '/contest/leaderboard', element: <LeaderboardPage /> },
  { path: '/contest/leaderboard/:week', element: <LeaderboardPage /> },
  { path: '/contest/answers/:week', element: <AnswersPage /> },
  { path: '/contest/player/:nickname', element: <ProfilePage /> },
  { path: '/contest/answers/:week/:board', element: <AnswerBoardPage /> },
  { path: '/contest/:week/:board', element: <ContestBoardPage /> },
  { path: '/learn', element: <LearnPage /> },
  { path: '/learn/glossary', element: <GlossaryPage /> },
  { path: '/learn/system', element: <SystemPage /> },
  { path: '/learn/quick', element: <QuickGuidePage /> },
  { path: '/learn/ex/:id', element: <ExercisePage /> },
  { path: '/learn/:chapter', element: <LessonPage /> },
  { path: '/dev/solver', element: <DevSolverPage /> },
  { path: '*', element: <NotFoundPage /> },
]);

export function App() {
  return (
    // Animations follow the system "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <RouterProvider router={router} />
    </MotionConfig>
  );
}
