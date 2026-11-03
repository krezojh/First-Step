import { createClient } from '@supabase/supabase-js';
import { photoAuthSettings as settings } from '../supabase/functions/_shared/photoAuth.js';
export { createPhotoLimiter } from '../supabase/functions/_shared/photoAuth.js';
export const photoAuthSettings = env => settings(env, createClient);
