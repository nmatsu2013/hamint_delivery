import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/apiClient';
import type { ListResponse, OptionListKey, OptionValue } from '../../../types/api';

export function getOptions(listKey?: OptionListKey) {
  const suffix = listKey ? `?listKey=${encodeURIComponent(listKey)}` : '';
  return api.get<ListResponse<OptionValue>>(`/options${suffix}`);
}

export function useOptions(listKey: OptionListKey) {
  return useQuery({
    queryKey: ['options', listKey],
    queryFn: () => getOptions(listKey),
    staleTime: 5 * 60 * 1000,
    select: (data) => data.items,
  });
}
