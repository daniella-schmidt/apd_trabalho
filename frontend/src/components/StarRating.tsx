import { useState } from "react";

export default function StarRating({ value, onChange }: { value: number; onChange: (val: number) => void }) {
  const [hover, setHover] = useState(0);

  return (
    <div className="star-rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((star) => {
        // Define o preenchimento baseado no hover ou no valor real
        const fillAmount = (hover || value) >= star ? 100 : (hover || value) >= star - 0.5 ? 50 : 0;
        
        return (
          <div key={star} className="star-wrapper">
            <span className="star-bg">★</span>
            <div className="star-fill" style={{ width: `${fillAmount}%` }}>★</div>
            {/* Área clicável para meia estrela (esquerda) */}
            <div 
              className="star-half left" 
              onClick={() => onChange(star - 0.5)} 
              onMouseEnter={() => setHover(star - 0.5)} 
            />
            {/* Área clicável para estrela inteira (direita) */}
            <div 
              className="star-half right" 
              onClick={() => onChange(star)} 
              onMouseEnter={() => setHover(star)} 
            />
          </div>
        );
      })}
    </div>
  );
}