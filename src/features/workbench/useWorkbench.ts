import { describeWorkbench, heartbeatIsFresh } from './model';
import { toast } from '../../components/ui/toast';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  CheckScope,
  WorkbenchRecord,
  WorkbenchService,
} from '../../services/workbench';

function subscribeToClock(notify: () => void) {
  const timer = window.setInterval(notify, 3000);
  return () => window.clearInterval(timer);
}

export function useWorkbench(
  initial: WorkbenchRecord,
  service: WorkbenchService,
) {
  const [record, setRecord] = useState(initial);
  const client = useQueryClient();
  const fresh = useSyncExternalStore(subscribeToClock, () =>
    heartbeatIsFresh(record.guardian?.at, Date.now()),
  );
  const refresh = useMutation({
    mutationFn: (scope: CheckScope | void) => service.refresh(scope || 'all'),
    onSuccess: (updated) => {
      setRecord(updated);
    },
  });
  const open = useMutation({
    mutationFn: (app: 'web' | 'code' | 'desktop') =>
      app === 'web' ? service.open() : service.install(app),
    onSuccess: (updated, app) => {
      setRecord(updated);
      if (app !== 'web') toast.success('已请求打开官方安装入口。');
    },
  });
  const control = useMutation({
    mutationFn: ({
      app,
      action,
    }: {
      app: 'web' | 'code' | 'desktop';
      action: 'start' | 'stop';
    }) => service.app(app, action),
    onSuccess: setRecord,
  });
  const recover = useMutation({
    mutationFn: (verifyBrowserVersion: boolean) =>
      service.recover(verifyBrowserVersion),
    onSuccess: setRecord,
  });
  const started = useRef(false);
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      if (!initial.observation) refresh.mutate();
    }
  }, [initial.observation, refresh]);
  const runCheck = refresh.mutate;
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    if (service.subscribe) {
      void service
        .subscribe(
          (next) => {
            if (
              active &&
              next.confirmedAt === initial.confirmedAt &&
              next.baselineVersion === record.baselineVersion
            ) {
              setRecord(next);
              void client.invalidateQueries({ queryKey: ['nodes'] });
            }
          },
          (error) => {
            if (active) toast.error(error);
          },
        )
        .then((unsubscribe) => {
          if (active) stop = unsubscribe;
          else unsubscribe();
        })
        .catch((error) => {
          if (active) toast.error(error);
        });
    } else {
      const timer = window.setInterval(() => runCheck(), 2 * 60 * 60 * 1000);
      stop = () => window.clearInterval(timer);
    }
    return () => {
      active = false;
      stop?.();
    };
  }, [initial.confirmedAt, record.baselineVersion, service, runCheck, client]);
  return {
    ...describeWorkbench(record, fresh, refresh.isPending),
    record,
    setRecord,
    refresh,
    open,
    control,
    recover,
    history: (cursor?: string) => service.history(cursor),
  };
}
export type WorkbenchModel = ReturnType<typeof useWorkbench>;
