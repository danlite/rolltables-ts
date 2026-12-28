import {Fragment} from 'react'
import {foldersAbove, hrefOf} from './tree.ts'

/** A path, in which each folder above leads to its page. */
export const PathLinks = ({path}: {path: string}) => (
  <p className="text-sm text-muted-foreground">
    <a href={hrefOf('/')} className="hover:underline">
      tables
    </a>
    {foldersAbove(path).map((folder) => (
      <Fragment key={folder}>
        /
        <a href={hrefOf(`${folder}/`)} className="hover:underline">
          {folder.slice(folder.lastIndexOf('/') + 1)}
        </a>
      </Fragment>
    ))}
    /{path.slice(path.lastIndexOf('/') + 1)}
  </p>
)
