import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Check } from 'lucide-react';

interface CarEquipmentProps {
  equipment: {
    confort: string[];
    securite: string[];
    multimedia: string[];
    autre: string[];
  };
}

export function CarEquipment({ equipment }: CarEquipmentProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Équipement</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Confort */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Confort</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {equipment.confort.map((item, index) => (
              <div key={index} className="flex items-start gap-2">
                <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                <span className="text-sm">{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Sécurité */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Sécurité</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {equipment.securite.map((item, index) => (
              <div key={index} className="flex items-start gap-2">
                <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                <span className="text-sm">{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Multimédia */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Multimédia</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {equipment.multimedia.map((item, index) => (
              <div key={index} className="flex items-start gap-2">
                <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                <span className="text-sm">{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Autre */}
        <div>
          <h3 className="font-semibold mb-3 text-blue-900">Autre</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {equipment.autre.map((item, index) => (
              <div key={index} className="flex items-start gap-2">
                <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                <span className="text-sm">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
