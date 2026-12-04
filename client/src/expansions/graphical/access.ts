/** Does this player have an expansion, and is it switched on (shared/expansions.ts)? */
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { ExpansionAccess, ExpansionId } from "@shared/expansions";

const KEY = ["/api/user/expansions"];

export function useExpansion(id: ExpansionId = "graphical") {
  const { user } = useAuth();
  const { data, isLoading } = useQuery<Record<ExpansionId, ExpansionAccess>>({
    queryKey: KEY,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const access = data?.[id] ?? { granted: false, enabled: false };
  const m = useMutation({
    mutationFn: async (enabled: boolean) => (await apiRequest("PUT", `/api/user/expansions/${id}`, { enabled })).json(),
    onMutate: (enabled: boolean) => {
      const prev = queryClient.getQueryData<Record<ExpansionId, ExpansionAccess>>(KEY);
      if (prev) queryClient.setQueryData(KEY, { ...prev, [id]: { ...prev[id], enabled } });
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) queryClient.setQueryData(KEY, ctx.prev); },
    onSuccess: (next) => queryClient.setQueryData(KEY, next),
  });
  return { ...access, on: !!user && access.granted && access.enabled, isLoading, setEnabled: (v: boolean) => m.mutate(v), saving: m.isPending };
}

