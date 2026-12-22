import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../lib/apiClient';

export interface PlacementStat {
  domain: string;
  placements: number;
}

export function useCollegePlacements() {
  return useQuery({
    queryKey: ['college', 'placements'],
    queryFn: () =>
      apiRequest<{ placements: PlacementStat[] }>('/api/colleges/mine/placements').then(
        (response) => response.placements
      ),
  });
}
