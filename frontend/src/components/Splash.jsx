export default function Splash() {
  return (
    <div className="splash">
      <div className="logo-icon" style={{ width: 72, height: 72, borderRadius: 20 }}>
        <img src="/logo.png" alt="Mr.Food" />
      </div>
      <div className="logo-text">mr.<span>food</span></div>
      <div className="spinner" />
    </div>
  )
}
