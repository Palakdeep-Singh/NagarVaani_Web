import React from 'react';
import { DashboardProvider, useStore } from './context/Store';
import { CallProvider } from './context/CallContext';
import { CallOverlay } from './components/CallOverlay';
import { getRoleLabel } from './utils/helper';
import { MainLayout } from './layouts/MainLayout';
import { Overview } from './views/Overview';
import { Analytics } from './views/Analytics';
import { Rankings } from './views/Rankings';
import { Suggestions } from './views/Suggestions';
import { HealthDept } from './views/HealthDept';
import { EducationDept } from './views/EducationDept';
import { DMView } from './views/DMView';
import { Officers } from './views/Officers';
import { Projects } from './views/Projects';
import { Funds } from './views/Funds';
import { Files } from './views/Files';
import { Comm } from './views/Comm';
import { VideoCall } from './views/VideoCall';
import { Login } from './views/Login';
import { KnowledgeGraph } from './views/KnowledgeGraph';
import { OfficerWorkspace } from './views/OfficerWorkspace';
import { DistrictMinistryDashboard } from './views/DistrictMinistryDashboard';
import LandingPage from './views/LandingPage';
import UserApp from './views/citizen_portal/UserApp';
import { AuthProvider } from './views/citizen_portal/mockHelpers';


type PortalProps = { setPortalChoice?: (v: string | null) => void };

const DashboardContent: React.FC<PortalProps> = ({ setPortalChoice }) => {
  const { activeTab, currentUser } = useStore();
  // When opened from the main portal's "CM Dashboard" choice, go straight to login
  const [showLogin, setShowLogin] = React.useState(!!setPortalChoice);
  const [portalView, setPortalView] = React.useState<'landing' | 'citizen'>('landing');

  if (!currentUser) {
    if (portalView === 'citizen') {
      return (
        <AuthProvider onLogout={() => setPortalView('landing')}>
          <UserApp />
        </AuthProvider>
      );
    }
    if (showLogin) {
      return (
        <Login
          setPortalChoice={(v) => {
            if (setPortalChoice) setPortalChoice(v);
            else if (v === 'citizen') { setShowLogin(false); setPortalView('citizen'); }
          }}
          onBack={() => {
            if (setPortalChoice) setPortalChoice(null);
            else { setShowLogin(false); setPortalView('landing'); }
          }}
        />
      );
    }
    return (
      <LandingPage
        onCitizen={() => {
          setPortalView('citizen');
        }}
        onAdmin={() => {
          setShowLogin(true);
        }}
      />
    );
  }

  const renderActiveView = () => {
    switch (activeTab) {
      case 'Overview':
        return <Overview />;
      case 'Analytics':
        return <Analytics />;
      case 'KnowledgeGraph':
        return <KnowledgeGraph />;
      case 'OfficerWorkspace':
        return <OfficerWorkspace />;
      case 'DistrictMinistry':
        return <DistrictMinistryDashboard />;
      case 'Rankings':
        return <Rankings />;
      case 'Suggestions':
        return <Suggestions />;
      case 'Health':
        return <HealthDept />;
      case 'Education':
        return <EducationDept />;
      case 'DM View':
        return <DMView />;
      case 'Officers':
        return <Officers />;
      case 'Projects':
        return <Projects />;
      case 'Funds':
        return <Funds />;
      case 'Files':
        return <Files />;
      case 'Communications':
        return <Comm />;
      case 'VideoCall':
        return <VideoCall />;
      default:
        return <Overview />;
    }
  };

  const roleLabel = getRoleLabel(currentUser);

  return (
    <CallProvider selfId={roleLabel} selfName={roleLabel}>
      <MainLayout>
        {renderActiveView()}
      </MainLayout>
      <CallOverlay />
    </CallProvider>
  );
};

function App(props: PortalProps) {
  return (
    <DashboardProvider>
      <DashboardContent setPortalChoice={props.setPortalChoice} />
    </DashboardProvider>
  );
}

export default App;
