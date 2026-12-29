import type { SiteId } from '../types';
import { buildEdwardsWorld } from './edwardsWorld';
import { buildKscWorld } from './kscWorld';
import { buildWhiteSandsWorld } from './whiteSandsWorld';
import type { SiteWorldHandle } from './worldTypes';

export function createSiteWorld(
  siteId: SiteId,
  anisotropy: number,
  isSoftwareGl: boolean
): SiteWorldHandle {
  switch (siteId) {
    case 'ksc33':
      return buildKscWorld(anisotropy, isSoftwareGl, { runwayEnd: '33' });
    case 'edw22':
      return buildEdwardsWorld('edw22', anisotropy, isSoftwareGl);
    case 'edw17':
      return buildEdwardsWorld('edw17', anisotropy, isSoftwareGl);
    case 'wssh23':
      return buildWhiteSandsWorld(anisotropy, isSoftwareGl);
    case 'ksc15':
    default:
      return buildKscWorld(anisotropy, isSoftwareGl, { runwayEnd: '15' });
  }
}
