import { useState } from "react";
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { useMe } from "./hooks/useMe";
import { GlobalSearch } from "./components/GlobalSearch";
import { NotificationBell } from "./components/NotificationBell";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { HomePage } from "./pages/HomePage";
import { ProjectPage } from "./pages/ProjectPage";
import { WorkspaceLayout } from "./layouts/WorkspaceLayout";
import { LauncherPage } from "./pages/LauncherPage";
import { WorkspaceClientDetailPage } from "./pages/workspace/WorkspaceClientDetailPage";
import { WorkspaceSupplierDetailPage } from "./pages/workspace/WorkspaceSupplierDetailPage";
import { WorkspaceProjectDetailPage } from "./pages/workspace/WorkspaceProjectDetailPage";
import { WorkspaceMilestoneDetailPage } from "./pages/workspace/WorkspaceMilestoneDetailPage";
import { WorkspaceTaskDetailPage } from "./pages/workspace/WorkspaceTaskDetailPage";
import { WorkspaceTodoDetailPage } from "./pages/workspace/WorkspaceTodoDetailPage";
import { WorkspaceTimeEntryDetailPage } from "./pages/workspace/WorkspaceTimeEntryDetailPage";
import { WorkspacePurchasingDetailPage } from "./pages/workspace/WorkspacePurchasingDetailPage";
import { WorkspacePurchasingLineDetailPage } from "./pages/workspace/WorkspacePurchasingLineDetailPage";
import { WorkspacePurchasingAiImportPage } from "./pages/workspace/WorkspacePurchasingAiImportPage";
import { WorkspaceMachinesPage } from "./pages/workspace/WorkspaceMachinesPage";
import { WorkspaceMachineDetailPage } from "./pages/workspace/WorkspaceMachineDetailPage";
import { WorkspaceServiceHistoryPage } from "./pages/workspace/WorkspaceServiceHistoryPage";
import { WorkspaceServiceHistoryDetailPage } from "./pages/workspace/WorkspaceServiceHistoryDetailPage";
import { WorkspaceWorkCompletePage } from "./pages/workspace/WorkspaceWorkCompletePage";
import { WorkspaceOrganizationPage } from "./pages/workspace/WorkspaceOrganizationPage";
import { WorkspaceHistoryPage } from "./pages/workspace/WorkspaceHistoryPage";
import { ProjectNotePage } from "./pages/ProjectNotePage";
import { NotesHomePage } from "./pages/NotesHomePage";
import { ProfilePage } from "./pages/ProfilePage";
import { WaitingPage } from "./pages/WaitingPage";
import { DashboardPage } from "./pages/DashboardPage";
import { QuickCreateProvider } from "./components/QuickCreateProvider";
import { House, Menu, X } from "lucide-react";

function Layout({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const location = useLocation();
  const { data } = useMe();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const user = data?.user;
  const isWorkspace = user ? location.pathname.startsWith("/workspace") : false;
  const isProjectNote = user
    ? /^\/p\/[^/]+\/notes\/[^/]+/.test(location.pathname)
    : false;

  const logout = async () => {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    await qc.invalidateQueries({ queryKey: ["me"] });
    nav("/login");
  };

  if (!user) {
    return <>{children}</>;
  }
  return (
    <QuickCreateProvider>
      <div className="flex min-h-screen flex-col">
      <header
        className={
          "no-print items-center justify-between border-b border-tesla-border bg-tesla-header px-4 py-3 text-white " +
          (isProjectNote ? "hidden" : "flex")
        }
      >
        <div className="flex flex-1 items-center gap-3 md:gap-6">
          <Link to="/" className="text-sm font-medium uppercase tracking-[0.2em]">
            Project ERP
          </Link>
          <div className="hidden items-center gap-6 md:flex">
            <Link
              to="/"
              className={`flex items-center gap-1.5 text-sm ${location.pathname === "/" ? "text-white" : "text-white/70 hover:text-white"}`}
            >
              <House className="h-4 w-4 opacity-90" aria-hidden />
              Home
            </Link>
            <Link 
              to="/workspace/projects" 
              className={`text-sm ${location.pathname.startsWith("/workspace/projects") || location.pathname.startsWith("/workspace/milestones") || location.pathname.startsWith("/workspace/tasks") || location.pathname.startsWith("/workspace/todos") || location.pathname.startsWith("/workspace/time-entries") ? "text-white" : "text-white/70 hover:text-white"}`}
            >
              Projects
            </Link>
            <Link 
              to="/workspace/machines" 
              className={`text-sm ${location.pathname.startsWith("/workspace/machines") || location.pathname.startsWith("/workspace/service-history") ? "text-white" : "text-white/70 hover:text-white"}`}
            >
              Machines
            </Link>
            <Link 
              to="/workspace/work-complete" 
              className={`text-sm ${location.pathname.startsWith("/workspace/work-complete") ? "text-white" : "text-white/70 hover:text-white"}`}
            >
              Log work
            </Link>
          <Link 
            to="/workspace/history" 
            className={`text-sm ${location.pathname.startsWith("/workspace/history") ? "text-white" : "text-white/70 hover:text-white"}`}
          >
            History
          </Link>
          <Link 
            to="/waiting" 
            className={`text-sm ${location.pathname.startsWith("/waiting") ? "text-white" : "text-white/70 hover:text-white"}`}
          >
            Waiting
          </Link>
            {user.globalRole === "org_admin" && (
              <Link
                to="/workspace/organization"
                className={`text-sm ${location.pathname.startsWith("/workspace/organization") ? "text-white" : "text-white/70 hover:text-white"}`}
              >
                Organization
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-sm text-white hover:bg-white/10 md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <div className="hidden items-center gap-3 text-sm md:flex">
          <GlobalSearch />
          <NotificationBell />
          <Link
            to="/profile"
            className="max-w-[200px] truncate text-white/60 hover:text-white"
            title="Edit profile"
          >
            <span className="sm:hidden">Profile</span>
            <span className="hidden sm:inline">
              {user.name}{" "}
              <span className="text-white/40">({user.org.name})</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-sm border border-white/20 px-2 py-1 hover:bg-white/10"
          >
            Log out
          </button>
        </div>
      </header>
      {mobileNavOpen && (
        <div className="no-print border-b border-tesla-border bg-tesla-header md:hidden">
          <nav className="flex flex-col p-4">
            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className={`flex items-center gap-2 rounded-sm px-3 py-2.5 text-sm ${location.pathname === "/" ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
            >
              <House className="h-4 w-4 opacity-90" aria-hidden />
              Home
            </Link>
            <Link
              to="/workspace/projects"
              onClick={() => setMobileNavOpen(false)}
              className={`rounded-sm px-3 py-2.5 text-sm ${location.pathname.startsWith("/workspace/projects") || location.pathname.startsWith("/workspace/milestones") || location.pathname.startsWith("/workspace/tasks") || location.pathname.startsWith("/workspace/todos") || location.pathname.startsWith("/workspace/time-entries") ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
            >
              Projects
            </Link>
            <Link
              to="/workspace/machines"
              onClick={() => setMobileNavOpen(false)}
              className={`rounded-sm px-3 py-2.5 text-sm ${location.pathname.startsWith("/workspace/machines") || location.pathname.startsWith("/workspace/service-history") ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
            >
              Machines
            </Link>
            <Link
              to="/workspace/work-complete"
              onClick={() => setMobileNavOpen(false)}
              className={`rounded-sm px-3 py-2.5 text-sm ${location.pathname.startsWith("/workspace/work-complete") ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
            >
              Log work
            </Link>
            <Link
              to="/workspace/history"
              onClick={() => setMobileNavOpen(false)}
              className={`rounded-sm px-3 py-2.5 text-sm ${location.pathname.startsWith("/workspace/history") ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
            >
              History
            </Link>
            {user.globalRole === "org_admin" && (
              <Link
                to="/workspace/organization"
                onClick={() => setMobileNavOpen(false)}
                className={`rounded-sm px-3 py-2.5 text-sm ${location.pathname.startsWith("/workspace/organization") ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
              >
                Organization
              </Link>
            )}
            <div className="mt-3 flex flex-col gap-2 border-t border-white/20 pt-3">
              <Link
                to="/profile"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-sm px-3 py-2.5 text-sm text-white/70 hover:bg-white/10 hover:text-white"
              >
                Profile ({user.name})
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  void logout();
                }}
                className="rounded-sm border border-white/20 px-3 py-2.5 text-left text-sm text-white/70 hover:bg-white/10 hover:text-white"
              >
                Log out
              </button>
            </div>
          </nav>
        </div>
      )}
      {isWorkspace || isProjectNote ? (
        <div className="flex min-h-0 flex-1">{children}</div>
      ) : (
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4">{children}</main>
      )}
    </div>
    </QuickCreateProvider>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading } = useMe();
  if (isLoading) {
    return (
      <div className="p-8 text-center text-slate-500">Loading…</div>
    );
  }
  if (!data?.user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <Layout>
            <LoginPage />
          </Layout>
        }
      />
      <Route
        path="/register"
        element={
          <Layout>
            <RegisterPage />
          </Layout>
        }
      />
      <Route
        path="/"
        element={
          <Layout>
            <AuthGate>
              <DashboardPage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/launcher"
        element={
          <Layout>
            <AuthGate>
              <LauncherPage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/workspace"
        element={
          <Layout>
            <AuthGate>
              <WorkspaceLayout />
            </AuthGate>
          </Layout>
        }
      >
        <Route index element={<Navigate to="projects" replace />} />
        <Route path="customers/:clientId" element={<WorkspaceClientDetailPage />} />
        <Route path="suppliers/:supplierId" element={<WorkspaceSupplierDetailPage />} />
        <Route path="projects/:projectId" element={<WorkspaceProjectDetailPage />} />
        <Route path="milestones/:milestoneId" element={<WorkspaceMilestoneDetailPage />} />
        <Route path="tasks/:taskId" element={<WorkspaceTaskDetailPage />} />
        <Route path="todos/:todoId" element={<WorkspaceTodoDetailPage />} />
        <Route path="time-entries/:timeEntryId" element={<WorkspaceTimeEntryDetailPage />} />
        <Route path="purchasing/ai-import" element={<WorkspacePurchasingAiImportPage />} />
        <Route path="purchasing/:procurementId" element={<WorkspacePurchasingDetailPage />} />
        <Route path="purchasing-lines/:lineId" element={<WorkspacePurchasingLineDetailPage />} />
        <Route path="machines" element={<WorkspaceMachinesPage />} />
        <Route path="machines/:assetId" element={<WorkspaceMachineDetailPage />} />
        <Route path="service-history" element={<WorkspaceServiceHistoryPage />} />
        <Route path="service-history/:logId" element={<WorkspaceServiceHistoryDetailPage />} />
        <Route path="work-complete" element={<WorkspaceWorkCompletePage />} />
        <Route path="organization" element={<WorkspaceOrganizationPage />} />
        <Route path="history" element={<WorkspaceHistoryPage />} />
        <Route path=":table" element={<HomePage />} />
      </Route>
      <Route
        path="/waiting"
        element={
          <Layout>
            <AuthGate>
              <WaitingPage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/notes"
        element={
          <Layout>
            <AuthGate>
              <NotesHomePage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/p/:projectId/notes/:noteId"
        element={
          <Layout>
            <AuthGate>
              <ProjectNotePage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/p/:id"
        element={
          <Layout>
            <AuthGate>
              <ProjectPage />
            </AuthGate>
          </Layout>
        }
      />
      <Route
        path="/profile"
        element={
          <Layout>
            <AuthGate>
              <ProfilePage />
            </AuthGate>
          </Layout>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
