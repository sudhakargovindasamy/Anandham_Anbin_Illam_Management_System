import { useTheme } from '../context/ThemeContext'
import { Icon } from './Icons'

export function ThemeToggle({ compact = false, className = '', style }) {
  const { isDark, toggleTheme } = useTheme()
  const label = isDark ? 'Light Mode' : 'Dark Mode'
  const iconName = isDark ? 'sun' : 'moon'

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`btn btn-secondary btn-sm theme-toggle-compact ${className}`.trim()}
        aria-label={`Switch to ${label}`}
        aria-pressed={isDark}
        title={`Switch to ${label}`}
        style={style}
      >
        <Icon name={iconName} size={17} />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`btn btn-secondary btn-sm theme-toggle-btn ${className}`.trim()}
      aria-label={`Switch to ${label}`}
      aria-pressed={isDark}
      style={style}
    >
      <Icon name={iconName} size={15} />
      <span>{label}</span>
    </button>
  )
}
