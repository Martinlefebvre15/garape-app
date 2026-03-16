import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Check } from 'lucide-react';

interface CarEquipmentCompactProps {
  equipment: {
    confort: string[];
    securite: string[];
    multimedia: string[];
    autre: string[];
  };
}

export function CarEquipmentCompact({ equipment }: CarEquipmentCompactProps) {
  const allEquipment = [
    ...equipment.confort,
    ...equipment.securite,
    ...equipment.multimedia,
    ...equipment.autre,
  ];

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle className="text-lg">Options</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-2 max-h-[500px] overflow-y-auto">
          {allEquipment.map((item, index) => (
            <div key={index} className="flex items-start gap-2">
              <Check className="h-3.5 w-3.5 text-green-600 mt-0.5 flex-shrink-0" />
              <span className="text-sm">{item}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
