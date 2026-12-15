import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AppBar, Avatar, Badge, BottomNavigation, BottomNavigationAction, Box, Chip, Divider, Drawer, Fab, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Paper, Toolbar, Tooltip, useMediaQuery, useColorScheme } from '@mui/material';
import { Typography } from '@/components/Typography';

import { useTheme } from '@mui/material/styles';
import Dashboard from '@mui/icons-material/SpaceDashboardOutlined';
import Receipt from '@mui/icons-material/ReceiptLongOutlined';
import Savings from '@mui/icons-material/SavingsOutlined';
import AddIncome from '@mui/icons-material/AddCardOutlined';
import Home from '@mui/icons-material/HomeWorkOutlined';
import Budget from '@mui/icons-material/PieChartOutlined';
import Chart from '@mui/icons-material/InsightsOutlined';
import Lock from '@mui/icons-material/EventAvailableOutlined';
import People from '@mui/icons-material/GroupsOutlined';
import History from '@mui/icons-material/HistoryOutlined';
import Settings from '@mui/icons-material/SettingsOutlined';
import Bell from '@mui/icons-material/NotificationsNoneOutlined';
import Add from '@mui/icons-material/Add';
import Menu_ from '@mui/icons-material/Menu';
import More from '@mui/icons-material/MoreHoriz';
import Logout from '@mui/icons-material/LogoutOutlined';
import { useAuth } from '@/features/auth/AuthProvider';
import { useRoom } from '@/features/rooms/RoomProvider';
import { useRoomRealtime } from '@/hooks/useRealtime';
import { useToast } from '@/components/Toast';
import { listNotifications } from '@/services/misc';
import { initials } from '@/lib/format';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';

const NAV: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/', label: 'Dashboard', icon: <Dashboard /> }, { to: '/expenses', label: 'Expenses', icon: <Receipt /> },
  { to: '/contributions', label: 'Contributions', icon: <Savings /> }, { to: '/income', label: 'Income', icon: <AddIncome /> },
  { to: '/rent', label: 'Rent', icon: <Home /> }, { to: '/budgets', label: 'Budgets', icon: <Budget /> },
  { to: '/reports', label: 'Reports', icon: <Chart /> }, { to: '/closing', label: 'Monthly closing', icon: <Lock /> },
  { to: '/members', label: 'Members', icon: <People /> }, { to: '/activity', label: 'Activity', icon: <History /> },
  { to: '/settings', label: 'Settings', icon: <Settings /> },
];
const BOTTOM = ['/', '/expenses', '/contributions'];
const WIDTH = 252;

export default function AppLayout() {
  const theme = useTheme(); const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const { room, userId, nameOf, rooms, switchRoom } = useRoom(); const { signOut, user } = useAuth();
  const toast = useToast(); const nav = useNavigate(); const loc = useLocation();
  const [drawer, setDrawer] = useState(false); const [menu, setMenu] = useState<HTMLElement | null>(null); const [roomMenu, setRoomMenu] = useState<HTMLElement | null>(null);
  const { mode, setMode } = useColorScheme();
  const install = useInstallPrompt();
  const live = useRoomRealtime(room.id, userId, (n) => toast.info(n.body ? `${n.title}: ${n.body}` : n.title));
  const notifs = useQuery({ queryKey: ['r', room.id, 'notifications'], queryFn: () => listNotifications(room.id) });
  const unread = notifs.data?.filter((n) => !n.read_at).length ?? 0;
  const bottomValue = BOTTOM.includes(loc.pathname) ? loc.pathname : 'more';

  const links = (
    <List sx={{ px: 1.5 }}>
      {NAV.map((n) => (
        <ListItemButton key={n.to} component={NavLink} to={n.to} end={n.to === '/'} onClick={() => setDrawer(false)}
          sx={{ borderRadius: 2, mb: 0.25, '&.active': { bgcolor: 'action.selected', color: 'primary.main', '& .MuiListItemIcon-root': { color: 'primary.main' } } }}>
          <ListItemIcon sx={{ minWidth: 40 }}>{n.icon}</ListItemIcon><ListItemText primary={n.label} slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 14 } } }} />
        </ListItemButton>
      ))}
    </List>
  );
  const brand = (
    <Box sx={{ px: 3, py: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box component="img" src="/icons/favicon.svg" alt="" sx={{ width: 32, height: 32 }} /><Typography variant="h6">RoomMate</Typography>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh' }}>
      {desktop ? (
        <Drawer variant="permanent" sx={{ width: WIDTH, flexShrink: 0, '& .MuiDrawer-paper': { width: WIDTH, boxSizing: 'border-box', borderRight: 1, borderColor: 'divider' } }}>{brand}{links}</Drawer>
      ) : (
        <Drawer open={drawer} onClose={() => setDrawer(false)} slotProps={{ paper: { sx: { width: WIDTH } } }}>{brand}{links}</Drawer>
      )}
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: 'background.paper', backgroundImage: 'none', pt: 'env(safe-area-inset-top)' }}>
          <Toolbar sx={{ gap: 1 }}>
            {!desktop && <IconButton edge="start" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu_ /></IconButton>}
            <Chip onClick={rooms.length > 1 ? (e) => setRoomMenu(e.currentTarget) : undefined} label={room.name} sx={{ maxWidth: { xs: 150, sm: 260 }, fontWeight: 700 }} />
            <Menu anchorEl={roomMenu} open={!!roomMenu} onClose={() => setRoomMenu(null)}>
              {rooms.map((r) => <MenuItem key={r.room.id} selected={r.room.id === room.id} onClick={() => { switchRoom(r.room.id); setRoomMenu(null); nav('/'); }}>{r.room.name}</MenuItem>)}
            </Menu>
            <Tooltip title={live ? 'Live: updates appear instantly' : 'Reconnecting… showing last known data'}>
              <Box aria-label={live ? 'Live' : 'Offline'} sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: live ? 'success.main' : 'warning.main' }} />
            </Tooltip>
            <Box sx={{ flex: 1 }} />
            {install.canInstall && <Chip label="Install app" color="primary" variant="outlined" onClick={install.prompt} sx={{ display: { xs: 'none', sm: 'inline-flex' } }} />}
            <IconButton aria-label="Notifications" onClick={() => nav('/notifications')}><Badge badgeContent={unread} color="error" max={99}><Bell /></Badge></IconButton>
            <IconButton aria-label="Profile menu" onClick={(e) => setMenu(e.currentTarget)}><Avatar sx={{ width: 32, height: 32, fontSize: 13, bgcolor: 'primary.main' }}>{initials(nameOf(userId))}</Avatar></IconButton>
            <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
              <Box sx={{ px: 2, py: 1 }}><Typography fontWeight={700}>{nameOf(userId)}</Typography><Typography variant="caption" color="text.secondary">{user?.email}</Typography></Box>
              <Divider />
              <MenuItem onClick={() => { setMode(mode === 'dark' ? 'light' : mode === 'light' ? 'system' : 'dark'); }}>Theme: {mode ?? 'system'} (tap to change)</MenuItem>
              <MenuItem onClick={() => { setMenu(null); nav('/settings'); }}>Settings</MenuItem>
              {install.canInstall && <MenuItem onClick={() => { setMenu(null); install.prompt(); }}>Install app</MenuItem>}
              <MenuItem onClick={() => signOut()}><ListItemIcon><Logout fontSize="small" /></ListItemIcon>Sign out</MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>
        <Box component="main" sx={{ flex: 1, p: { xs: 2, md: 4 }, pb: { xs: 14, md: 4 }, maxWidth: 1280, width: '100%', mx: 'auto', minWidth: 0 }}>
          <Outlet />
        </Box>
      </Box>
      {!desktop && (
        <>
          <Fab color="primary" aria-label="Add expense" onClick={() => nav('/expenses?add=1')}
            sx={{ position: 'fixed', right: 20, bottom: 'calc(76px + env(safe-area-inset-bottom))', zIndex: 1200 }}><Add /></Fab>
          <Paper sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1100, borderRadius: 0, pb: 'env(safe-area-inset-bottom)' }}>
            <BottomNavigation value={bottomValue} onChange={(_, v) => (v === 'more' ? setDrawer(true) : nav(v))} showLabels>
              <BottomNavigationAction value="/" label="Home" icon={<Dashboard />} />
              <BottomNavigationAction value="/expenses" label="Expenses" icon={<Receipt />} />
              <BottomNavigationAction value="/contributions" label="Dues" icon={<Savings />} />
              <BottomNavigationAction value="more" label="More" icon={<More />} />
            </BottomNavigation>
          </Paper>
        </>
      )}
    </Box>
  );
}
