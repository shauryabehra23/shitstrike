import { HashRouter, Route, Routes } from "react-router-dom";
import { Providers } from "@/components/providers";
import DashboardLayout from "@/pages/dashboard/DashboardLayout";
import DashboardPage from "@/pages/dashboard/DashboardPage";
import PlatformsPage from "@/pages/dashboard/PlatformsPage";
import SheetDetailPage from "@/pages/dashboard/SheetDetailPage";
import HomePage from "@/pages/HomePage";
import NotFoundPage from "@/pages/NotFoundPage";

export function App() {
  return (
    <Providers>
      <HashRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="platforms" element={<PlatformsPage />} />
            <Route path=":sheetId" element={<SheetDetailPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </HashRouter>
    </Providers>
  );
}

export default App;
