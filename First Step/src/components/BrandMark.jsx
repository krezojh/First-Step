// "First Step" 글자와 잎. 시작·로딩·가입 화면과 앱 안의 기록·나 탭이 모두 이 모양을 쓴다
export function LeafMark(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3 21 18 5M7 17C-1 7 9 2 22 2c0 13-5 21-15 15Z" />
      <path d="m8 9 1 6 6 1" />
    </svg>
  );
}

// 크기는 감싸는 요소의 글자 크기를 따른다
export default function BrandMark({ className = '' }) {
  return <span className={`fs-wordmark ${className}`.trim()}>First Step <LeafMark /></span>;
}
