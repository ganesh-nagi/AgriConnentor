interface DemoRoleOption {
  role: string
  persona: string
  email: string
}

const DEMO_ROLE_OPTIONS: readonly DemoRoleOption[] = [
  {
    role: 'Seller',
    persona: 'Ramesh · Eluru Farm',
    email: 'seller01@demo.agriconnentor.local',
  },
  {
    role: 'Buyer',
    persona: 'Suresh · Krishna Supply',
    email: 'buyer01@demo.agriconnentor.local',
  },
  {
    role: 'Buyer + Seller',
    persona: 'Mahesh · Dual Workspace',
    email: 'both01@demo.agriconnentor.local',
  },
  {
    role: 'Transporter',
    persona: 'Raghu · Farm Fleet',
    email: 'transporter01@demo.agriconnentor.local',
  },
]

/**
 * Renders 1-click demo email shortcuts for the login form without storing or prefilling passwords.
 */
export function DemoRolePicker({
  onSelectEmail,
}: {
  onSelectEmail: (email: string) => void
}) {
  return (
    <section className="demo-role-picker" aria-label="Demo role quick-fill">
      <div className="demo-role-header">
        <strong>Quick-fill demo role</strong>
        <span>Switch accounts in 1 click</span>
      </div>
      <div className="demo-role-grid">
        {DEMO_ROLE_OPTIONS.map((option) => (
          <button
            key={option.email}
            type="button"
            className="demo-role-btn"
            onClick={() => onSelectEmail(option.email)}
          >
            <span className="demo-role-title">{option.role}</span>
            <small className="demo-role-persona">{option.persona}</small>
            <code className="demo-role-email">{option.email}</code>
          </button>
        ))}
      </div>
      <p className="demo-role-note">
        Fills demo email only — enter your local demo password.
      </p>
    </section>
  )
}
