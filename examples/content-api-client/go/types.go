package contentclient

import "fmt"

type ContentApiError struct {
	Status  int
	Code    string
	Message string
}

func (e *ContentApiError) Error() string {
	return fmt.Sprintf("content api error (%d %s): %s", e.Status, e.Code, e.Message)
}

type PaginationMeta struct {
	Page      int `json:"page"`
	PageSize  int `json:"pageSize"`
	PageCount int `json:"pageCount"`
	Total     int `json:"total"`
}

type ContentEntry struct {
	ID          string         `json:"id"`
	Slug        string         `json:"slug"`
	Values      map[string]any `json:"values"`
	PublishedAt *string        `json:"publishedAt"`
	UpdatedAt   *string        `json:"updatedAt"`
}

type CollectionMeta struct {
	Slug       string  `json:"slug"`
	Kind       string  `json:"kind"`
	Name       string  `json:"name"`
	BoundModel *string `json:"boundModel"`
	Source     string  `json:"source"`
	FieldCount *int    `json:"fieldCount,omitempty"`
}

type CollectionFieldDefinition struct {
	Key      string `json:"key"`
	Type     string `json:"type"`
	Required bool   `json:"required"`
	Label    string `json:"label"`
	Sort     int    `json:"sort"`
}

type CollectionResponse struct {
	Version    string                      `json:"version"`
	Collection CollectionMeta              `json:"collection"`
	Fields     []CollectionFieldDefinition `json:"fields"`
	Locale     string                      `json:"locale,omitempty"`
	Locales    []string                    `json:"locales,omitempty"`
	Entries    []ContentEntry              `json:"entries"`
	Pagination *PaginationMeta             `json:"pagination,omitempty"`
}

type CollectionsListResponse struct {
	Version     string           `json:"version"`
	Collections []CollectionMeta `json:"collections"`
}

type ErrorEnvelope struct {
	Error struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

type CollectionQueryOptions struct {
	Locale             string
	Populate           []string
	Fields             []string
	Sort               string
	Page               int
	PageSize           int
	PaginationPage     int
	PaginationPageSize int
	Filters            map[string]map[string]string
}

type MediaQueryOptions struct {
	W      int
	H      int
	Q      int
	Resize string
	Format string
}
