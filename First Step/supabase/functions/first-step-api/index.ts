import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { getAISettings } from '../_shared/photoJudge.js';
import { photoAuthSettings } from '../_shared/photoAuth.js';
import { createPhotoHandler } from '../_shared/photoHandler.js';

const env = Deno.env.toObject();
Deno.serve(createPhotoHandler({ ...getAISettings(env), ...photoAuthSettings(env, createClient) }));
