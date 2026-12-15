import { Box, Paper } from '@mui/material';
import { Typography } from '@/components/Typography';

export default function ConfigMissing() {
  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Paper sx={{ p: 4, maxWidth: 560 }}>
        <Typography variant="h5" gutterBottom>Supabase is not configured</Typography>
        <Typography sx={{ mb: 2 }}>Set these environment variables (see <code>.env.example</code>), then restart or redeploy:</Typography>
        <Box component="pre" sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2, overflow: 'auto', m: 0 }}>{'VITE_SUPABASE_URL\nVITE_SUPABASE_ANON_KEY'}</Box>
        <Typography color="text.secondary" sx={{ mt: 2 }}>Use the anon/publishable key only. Never put the service_role key in this app.</Typography>
      </Paper>
    </Box>
  );
}
