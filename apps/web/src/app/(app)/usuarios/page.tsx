'use client';

import { useState } from 'react';
import { Button, Empty, ErrorNote, Field, inputClass, Loading, Notice, PageHeader, panelClass } from '@/components/ui';
import { api } from '@/lib/api';
import { type MessageKey, useI18n } from '@/lib/i18n';
import { useMe } from '@/lib/session';
import type { Paginated, Role, UserRow } from '@/lib/types';
import { useApi } from '@/lib/use-api';

const ROLES: Exclude<Role, 'SUPER_ADMIN'>[] = ['TEACHER', 'STUDENT', 'GUARDIAN', 'DIRECTOR'];
const PAGE_SIZE = 25;

export default function UsersPage() {
  const { t } = useI18n();
  const [role, setRole] = useState<string>('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (role) params.set('role', role);
  if (query) params.set('q', query);
  const users = useApi<Paginated<UserRow>>(`/users?${params}`);
  const pages = users.data ? Math.max(1, Math.ceil(users.data.meta.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title={t('nav.users')}
        subtitle={t('users.subtitle')}
        actions={
          <Button variant={creating ? 'quiet' : 'primary'} onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            {creating ? t('common.cancel') : t('users.new')}
          </Button>
        }
      />
      {notice && (
        <div className="mb-6">
          <Notice>{notice}</Notice>
        </div>
      )}
      {creating && (
        <NewUser
          onCreated={() => {
            setCreating(false);
            setNotice(t('users.created'));
            void users.reload();
          }}
        />
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(q.trim());
        }}
        className="mb-5 flex flex-wrap items-end gap-3"
      >
        <Field label={t('users.role')}>
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            className={inputClass}
          >
            <option value="">{t('users.all')}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </select>
        </Field>
        <label className="min-w-[14rem] flex-1 text-sm">
          <span className="sr-only">{t('users.search')}</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('users.search')} className={inputClass} />
        </label>
      </form>

      {users.loading && !users.data && <Loading />}
      {users.error && <ErrorNote error={users.error} onRetry={users.reload} />}
      {users.data && users.data.data.length === 0 && <Empty title={t('users.empty')} />}
      {users.data && users.data.data.length > 0 && (
        <>
          <div className="overflow-x-auto rounded-[24px] bg-surface ring-1 ring-line">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <caption className="sr-only">{t('users.caption')}</caption>
              <thead className="border-b border-line text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">{t('common.name')}</th>
                  <th scope="col" className="px-5 py-3 font-medium">{t('users.role')}</th>
                  <th scope="col" className="px-5 py-3 font-medium">{t('users.status')}</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">{t('users.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.data.data.map((user) => (
                  <UserRowView key={user.id} user={user} onChanged={(msg) => { setNotice(msg); void users.reload(); }} />
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <Button variant="quiet" onClick={() => setPage((p) => p - 1)} disabled={page <= 1}>
                {t('users.prev')}
              </Button>
              <span className="text-muted">{t('users.page', { page, pages })}</span>
              <Button variant="quiet" onClick={() => setPage((p) => p + 1)} disabled={page >= pages}>
                {t('users.next')}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function UserRowView({ user, onChanged }: { user: UserRow; onChanged: (message: string | null) => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const [settingPassword, setSettingPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSelf = user.id === me.user.id;

  async function patch(body: object, message: string | null) {
    setBusy(true);
    setError(null);
    try {
      await api('PATCH', `/users/${user.id}`, body);
      setSettingPassword(false);
      setPassword('');
      onChanged(message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const statusColor = { ACTIVE: 'text-present', INVITED: 'text-late', SUSPENDED: 'text-absent' }[user.status];

  return (
    <tr className="align-top">
      <td className="px-5 py-3">
        <span className="block font-medium text-ink">
          {user.lastName}, {user.firstName}
        </span>
        <span className="text-muted">{user.email}</span>
        {user.guardianOf && user.guardianOf.length > 0 && (
          <span className="block text-xs text-muted">
            {t('users.childrenOf', { names: user.guardianOf.map((g) => `${g.firstName} ${g.lastName}`).join(', ') })}
          </span>
        )}
      </td>
      <td className="px-5 py-3">{user.roles.map((r) => t(`role.${r}` as MessageKey)).join(', ')}</td>
      <td className={`px-5 py-3 font-medium ${statusColor}`}>{t(`users.${user.status}` as MessageKey)}</td>
      <td className="px-5 py-3 text-right">
        {!isSelf && (
          <div className="flex flex-wrap justify-end gap-2">
            {settingPassword ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void patch({ password }, t('users.passwordSet'));
                }}
                className="flex flex-wrap justify-end gap-2"
              >
                <label className="text-sm">
                  <span className="sr-only">{t('users.newPassword')}</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('users.newPassword')}
                    className={`${inputClass} w-48`}
                  />
                </label>
                <Button type="submit" busy={busy}>
                  {t('common.save')}
                </Button>
                <Button type="button" variant="quiet" onClick={() => setSettingPassword(false)}>
                  {t('common.cancel')}
                </Button>
              </form>
            ) : (
              <>
                <Button variant="quiet" onClick={() => setSettingPassword(true)}>
                  {t('users.setPassword')}
                </Button>
                {user.status === 'ACTIVE' && (
                  <Button variant="quiet" busy={busy} onClick={() => void patch({ status: 'SUSPENDED' }, null)}>
                    {t('users.suspend')}
                  </Button>
                )}
                {user.status === 'SUSPENDED' && (
                  <Button variant="quiet" busy={busy} onClick={() => void patch({ status: 'ACTIVE' }, null)}>
                    {t('users.reactivate')}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-absent">{error}</p>}
      </td>
    </tr>
  );
}

function NewUser({ onCreated }: { onCreated: () => void }) {
  const me = useMe();
  const { t, errorText } = useI18n();
  const [form, setForm] = useState({ role: 'TEACHER', firstName: '', lastName: '', email: '', password: '' });
  const [guardian, setGuardian] = useState({ firstName: '', lastName: '', email: '', relationship: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const setG = (key: keyof typeof guardian) => (e: React.ChangeEvent<HTMLInputElement>) => setGuardian((g) => ({ ...g, [key]: e.target.value }));
  const withGuardian = form.role === 'STUDENT' && guardian.email.trim() !== '';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/users', {
        role: form.role,
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        password: form.password || undefined,
        guardians: withGuardian ? [{ ...guardian, isPrimary: true }] : undefined,
      });
      onCreated();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${panelClass} mb-8 grid gap-4 sm:grid-cols-2`}>
      <Field label={t('users.role')}>
        <select value={form.role} onChange={set('role')} className={inputClass}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r === 'GUARDIAN' ? (me.country.labels.guardian ?? t('role.GUARDIAN')) : t(`role.${r}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('common.email')}>
        <input required type="email" value={form.email} onChange={set('email')} className={inputClass} />
      </Field>
      <Field label={t('common.firstName')}>
        <input required value={form.firstName} onChange={set('firstName')} className={inputClass} />
      </Field>
      <Field label={t('common.lastName')}>
        <input required value={form.lastName} onChange={set('lastName')} className={inputClass} />
      </Field>
      <Field label={t('users.passwordOptional')} hint={t('users.passwordOptionalHint')}>
        <input type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} className={inputClass} />
      </Field>
      {form.role === 'STUDENT' && (
        <fieldset className="grid gap-4 rounded-md bg-board/60 p-4 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-1 font-serif text-base font-semibold text-ink">{t('users.guardianOptional')}</legend>
          <p className="text-xs text-muted sm:col-span-2">{t('users.guardianHint')}</p>
          <Field label={t('common.email')}>
            <input type="email" value={guardian.email} onChange={setG('email')} className={inputClass} />
          </Field>
          <Field label={t('users.relationship')}>
            <input required={withGuardian} value={guardian.relationship} onChange={setG('relationship')} className={inputClass} />
          </Field>
          <Field label={t('common.firstName')}>
            <input required={withGuardian} value={guardian.firstName} onChange={setG('firstName')} className={inputClass} />
          </Field>
          <Field label={t('common.lastName')}>
            <input required={withGuardian} value={guardian.lastName} onChange={setG('lastName')} className={inputClass} />
          </Field>
        </fieldset>
      )}
      {error && <p role="alert" className="text-sm text-absent sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" busy={busy}>
          {busy ? t('common.creating') : t('users.new')}
        </Button>
      </div>
    </form>
  );
}
