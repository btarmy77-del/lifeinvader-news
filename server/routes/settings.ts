import { Router } from 'express';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import {
  getPublicSettings,
  updateSettings,
} from '../services/settingsService.js';
import { testAIConnection } from '../services/aiService.js';
import { logActivity } from '../db/index.js';

export const settingsRouter = Router();

settingsRouter.get('/', requireAuth, async (_req, res) => {
  try {
    const settings = await getPublicSettings();
    res.json({ settings });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load settings.',
    });
  }
});

settingsRouter.put('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const settings = await updateSettings(req.body || {});
    await logActivity({
      action: 'SETTINGS_UPDATED',
      entityType: 'settings',
      summary: `Updated newsroom / AI configuration (${settings.aiProvider}: ${settings.aiModel})`,
      actorName: req.user?.name || 'Reporter',
    });
    res.json({ settings });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to update settings.',
    });
  }
});

settingsRouter.post('/test-ai', requireAuth, async (_req, res) => {
  try {
    const result = await testAIConnection();
    res.status(result.ok ? 200 : 400).json({
      ...result,
      error: result.ok ? undefined : result.message,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Connection test failed.';
    res.status(400).json({
      ok: false,
      message,
      error: message,
    });
  }
});
