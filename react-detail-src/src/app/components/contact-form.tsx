import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Phone, Mail, MapPin } from 'lucide-react';

export function ContactForm() {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Handle form submission
    alert('Votre demande a été envoyée !');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Intéressé par ce véhicule ?</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="nom">Nom *</Label>
              <Input id="nom" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="prenom">Prénom *</Label>
              <Input id="prenom" required />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input id="email" type="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="telephone">Téléphone *</Label>
              <Input id="telephone" type="tel" required />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="message">Votre message</Label>
            <Textarea 
              id="message" 
              rows={4}
              placeholder="Je suis intéressé par ce véhicule. Merci de me contacter..."
            />
          </div>

          <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700">
            Envoyer ma demande
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t space-y-3">
          <h3 className="font-semibold mb-4">Coordonnées du vendeur</h3>
          <div className="flex items-center gap-3 text-sm">
            <MapPin className="h-4 w-4 text-blue-600" />
            <span>Rue de l'Industrie 45, 1400 Nivelles</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Phone className="h-4 w-4 text-blue-600" />
            <a href="tel:+3267211234" className="text-blue-600 hover:underline">
              +32 67 21 12 34
            </a>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Mail className="h-4 w-4 text-blue-600" />
            <a href="mailto:info@carsys.be" className="text-blue-600 hover:underline">
              info@carsys.be
            </a>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
