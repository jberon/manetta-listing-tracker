import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { StickyNote, User, Trash2, Send } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { type ListingNote, NOTE_AUTHORS } from "@shared/schema";

interface ListingNotesProps {
  listingId: string;
}

export function ListingNotes({ listingId }: ListingNotesProps) {
  const [newNote, setNewNote] = useState("");
  const [selectedAuthor, setSelectedAuthor] = useState<string | null>(null);

  const { data: notes = [], isLoading } = useQuery<ListingNote[]>({
    queryKey: ["/api/listings", listingId, "notes"],
  });

  const createNoteMutation = useMutation({
    mutationFn: async ({ author, content }: { author: string; content: string }) => {
      return apiRequest("POST", `/api/listings/${listingId}/notes`, { author, content });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/listings", listingId, "notes"] });
      setNewNote("");
      setSelectedAuthor(null);
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: string) => {
      return apiRequest("DELETE", `/api/notes/${noteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/listings", listingId, "notes"] });
    },
  });

  const handleSubmit = () => {
    if (!selectedAuthor || !newNote.trim()) return;
    createNoteMutation.mutate({ author: selectedAuthor, content: newNote.trim() });
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const getAuthorColor = (author: string) => {
    return author === "Dean" 
      ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
      : "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <StickyNote className="h-5 w-5" />
          Notes
          {notes.length > 0 && (
            <span className="text-sm font-normal text-muted-foreground">({notes.length})</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          <div className="flex gap-2">
            {NOTE_AUTHORS.map((author) => (
              <Button
                key={author}
                size="sm"
                variant={selectedAuthor === author ? "default" : "outline"}
                onClick={() => setSelectedAuthor(selectedAuthor === author ? null : author)}
                className="flex items-center gap-1.5"
                data-testid={`button-author-${author.toLowerCase()}`}
              >
                <User className="h-3.5 w-3.5" />
                {author}
              </Button>
            ))}
          </div>
          
          {selectedAuthor && (
            <div className="space-y-2">
              <Textarea
                placeholder={`Add a note as ${selectedAuthor}...`}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className="min-h-[80px] resize-none"
                data-testid="input-note-content"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setNewNote("");
                    setSelectedAuthor(null);
                  }}
                  data-testid="button-cancel-note"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleSubmit}
                  disabled={!newNote.trim() || createNoteMutation.isPending}
                  data-testid="button-submit-note"
                >
                  <Send className="h-3.5 w-3.5 mr-1.5" />
                  Add Note
                </Button>
              </div>
            </div>
          )}
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading notes...</p>
        ) : notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet. Select Dean or Rob to add one.</p>
        ) : (
          <div className="space-y-3">
            {notes.map((note) => (
              <div
                key={note.id}
                className="p-3 rounded-md bg-muted/50 space-y-2"
                data-testid={`note-${note.id}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${getAuthorColor(note.author)}`}>
                      {note.author}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(note.createdAt.toString())}
                    </span>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() => deleteNoteMutation.mutate(note.id)}
                    disabled={deleteNoteMutation.isPending}
                    data-testid={`button-delete-note-${note.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="text-sm whitespace-pre-wrap">{note.content}</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
